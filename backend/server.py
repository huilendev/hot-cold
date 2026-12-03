"""Hot / Cold backend. Serves docs/API.md.

    uv run server.py      → http://localhost:8000 (Mac)  ·  port 7860 on a Hugging Face Space

Clipstral runs in this process. Mistral Large 4 (Le Chonk) and Voxtral go through the Mistral API.
On first boot in the cloud it builds the image bank from Open Images and saves it to a Hugging Face
dataset; later boots download it. The server answers /api/health right away and the game routes
return 503 with the build status until the bank is ready.
"""
from __future__ import annotations

import json
import random
import re
import threading
import time
import uuid
from dataclasses import dataclass, field

import numpy as np
import uvicorn
from fastapi import FastAPI, File, Form, HTTPException, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from PIL import Image
from pydantic import BaseModel

import bank_store
import mistral
from config import (ALLOWED_ORIGINS, BANK, HERE, IMAGES, LABELS, MAX_GUESSES, MAX_HINTS, MISTRAL_API_KEY,
                    MOSAIC_COLS, PORT, ROUND_TTL_S, WIN_RANK)

# ---------- Startup: model and bank load in the background ----------

STATE = {"ready": False, "status": "Starting", "progress": 0.0}
META: list[dict] = []
VECS = np.zeros((0, 1024), dtype=np.float32)
INDEX: dict[str, int] = {}
TARGETS: list[int] = []
TOTAL = 0
clip = None
clip_lock = threading.Lock()


def progress(status: str, value: float) -> None:
    STATE["status"], STATE["progress"] = status, round(value, 3)
    print(f"[startup] {status}")


def findable_from_descriptions(max_candidates: int = 400) -> list[int]:
    """For banks without targets.json (the local Unsplash one): keep photos whose own description finds them."""
    cands = [i for i, m in enumerate(META) if 15 <= len(m.get("description", "")) <= 200]
    random.Random(3).shuffle(cands)
    keep = []
    for start in range(0, min(len(cands), max_candidates), 32):
        batch = cands[start : start + 32]
        sims = clip.embed_texts([META[i]["description"] for i in batch]).numpy() @ VECS.T
        keep += [i for row, i in zip(sims, batch) if int((row > row[i]).sum()) + 1 <= WIN_RANK]
    return keep or list(range(TOTAL))


def load_bank() -> None:
    global META, VECS, INDEX, TARGETS, TOTAL
    META = json.loads((BANK / "meta.json").read_text())
    VECS = np.load(BANK / "vectors.f16.npy").astype(np.float32)
    INDEX = {m["id"]: i for i, m in enumerate(META)}
    TOTAL = len(META)
    if (BANK / "targets.json").exists():
        TARGETS = [INDEX[i] for i in json.loads((BANK / "targets.json").read_text()) if i in INDEX]
    else:
        TARGETS = findable_from_descriptions()
    print(f"[bank] {TOTAL} photos, {len(TARGETS)} can be the hidden one")


def startup() -> None:
    global clip
    try:
        if MISTRAL_API_KEY:
            mistral.pick_chat_model()
        else:
            print("[warn] MISTRAL_API_KEY is empty: Le Chonk will use prewritten lines and voice input is off.")
        progress("Loading Clipstral", 0.0)
        from clipstral_loader import Clipstral

        clip = Clipstral()
        local_legacy = (BANK / "meta.json").exists() and (BANK / "vectors.f16.npy").exists()
        if not (local_legacy or bank_store.pull()):
            if not MISTRAL_API_KEY:
                raise RuntimeError("Building the bank needs MISTRAL_API_KEY (Le Chonk picks the hidden photos).")
            import bank_openimages

            bank_openimages.build(clip, progress)
            progress("Saving the bank to Hugging Face", 0.995)
            bank_store.push()
        load_bank()
        STATE.update(ready=True, status="Ready", progress=1.0)
    except Exception as error:  # noqa: BLE001
        STATE.update(status=f"Failed: {error}")
        print(f"[startup] failed: {error}")
        raise


def require_ready() -> None:
    if not STATE["ready"]:
        raise HTTPException(503, f"The game is getting ready: {STATE['status']}")


# ---------- Helpers ----------

SYSTEM = (HERE / "prompts" / "chonk.txt").read_text()
LANG_NAME = {"es": "Rioplatense Spanish (voseo)", "en": "English"}


def heat_for(rank: int) -> float:
    return 1.0 if rank <= WIN_RANK else round(float(1 - np.log(rank) / np.log(TOTAL)), 3)


def label_for(rank: int) -> str:
    if rank <= WIN_RANK:
        return "found"
    heat = heat_for(rank)
    for floor, name in LABELS:
        if heat >= floor:
            return name
    return "freezing"


def mosaic_for(idx: int, label: str) -> dict:
    cols = MOSAIC_COLS[label]
    img = Image.open(IMAGES / f"{META[idx]['id']}.jpg").convert("RGB")
    rows = max(1, round(cols * img.height / img.width))
    small = img.resize((cols, rows), Image.Resampling.BOX)
    return {"cols": cols, "rows": rows, "colors": ["#%02x%02x%02x" % small.getpixel((x, y)) for y in range(rows) for x in range(cols)]}


def public(m: dict) -> dict:
    """Photo as the UI sees it. Open Images photos are served by this backend (relative URLs)."""
    out = {k: m[k] for k in ("id", "width", "height", "blur_hash", "credit") if k in m}
    out["url"] = m.get("url") or f"/api/img/{m['id']}.jpg"
    out["thumb"] = m.get("thumb") or f"/api/img/{m['id']}_t.jpg"
    return out


def about(m: dict) -> str:
    return m.get("caption") or m.get("description") or ", ".join(m.get("labels", [])) or "a photo"


def ev(model: str, step: str, detail: str, ms: int) -> dict:
    return {"model": model, "step": step, "detail": detail, "ms": ms}


# ---------- Rounds ----------


@dataclass
class Round:
    target: int
    lang: str
    guesses: list[dict] = field(default_factory=list)
    hints: list[str] = field(default_factory=list)
    won: bool = False
    gave_up: bool = False
    created: float = field(default_factory=time.time)

    @property
    def over(self) -> bool:
        return self.won or self.gave_up or len(self.guesses) >= MAX_GUESSES

    @property
    def best_label(self) -> str:
        return label_for(min(g["rank"] for g in self.guesses)) if self.guesses else "start"


rounds: dict[str, Round] = {}


def get_round(round_id: str) -> Round:
    require_ready()
    now = time.time()
    for k in [k for k, r in rounds.items() if now - r.created > ROUND_TTL_S]:
        rounds.pop(k, None)
    r = rounds.get(round_id)
    if not r:
        raise HTTPException(404, "Unknown or expired round. Start a new one.")
    return r


# ---------- Le Chonk ----------

FALLBACK = {
    "en": {
        "intro": "I hid a photo. Describe it to me.",
        "freezing": "Freezing. Try a completely different idea.",
        "cold": "Cold. Think about what it could be.",
        "warm": "Warm. Something in there is right.",
        "hot": "Hot. Now add a detail.",
        "burning": "Burning. One more word.",
        "found": "Found it. I'm almost impressed.",
        "hint": "Look at the colors. That's all you get.",
        "end": "Good game. Another one?",
    },
    "es": {
        "intro": "Escondí una foto. Describímela.",
        "freezing": "Helado. Probá con otra idea.",
        "cold": "Frío. Pensá qué podría ser.",
        "warm": "Tibio. Algo de eso va.",
        "hot": "Caliente. Sumale un detalle.",
        "burning": "Te quemás. Una palabra más.",
        "found": "La encontraste. Casi me impresionás.",
        "hint": "Mirá los colores. Es todo lo que te digo.",
        "end": "Buena partida. ¿Otra?",
    },
}

HINT_STEPS = [
    "Give the first hint: what kind of thing it is (an animal, food, an object, a vehicle, a plant, a place) and where it is.",
    "Give the second hint: the main colors and one detail of the main subject, still without naming it.",
    "Give the last hint: a strong clue, like what it's used for, what it does or what it looks like, without saying its name.",
]


def chonk_line(r: Round, moment: str) -> tuple[str, list[dict]]:
    system = SYSTEM.format(total=f"{TOTAL:,}", language=LANG_NAME[r.lang])
    meta = META[r.target]
    history = "\n".join(
        (f'{i + 1}. "{g["text"]}"' if g.get("kind") != "photo" else f"{i + 1}. picked a similar-looking photo ({g['text'][8:]})")
        + f' → {g["label"]} (rank {g["rank"]} of {TOTAL})'
        for i, g in enumerate(r.guesses)) or "(no guesses yet)"
    given = "\n".join(f"- {h}" for h in r.hints) or "(none yet)"
    context = (f"Private note about the hidden photo (never quote it): {about(meta)}\n"
               f"The player wins when the photo lands in the top {WIN_RANK}, so a short, accurate description is enough.\n\n"
               f"Player's guesses so far, oldest first:\n{history}\n\nClues you already gave:\n{given}\n\n")
    if moment == "intro":
        user = context + "Write the opening line: you just hid this photo. Tease one tiny, vague thing about it to get them started."
        detail = "Le Chonk looked at the hidden photo and wrote the intro"
    elif moment == "guess":
        last = r.guesses[-1]
        trend = ""
        if len(r.guesses) > 1:
            prev = r.guesses[-2]["rank"]
            trend = " It's warmer than the previous guess." if last["rank"] < prev else (" It's colder than the previous guess." if last["rank"] > prev else "")
        said = f"picked a photo that looks like this: {last['text'][8:]}" if last.get("kind") == "photo" else f'said "{last["text"]}"'
        user = context + (f"In the latest guess the player {said} ({last['label']}).{trend} "
                          "React to it: say what in it matches the photo and what doesn't, and point them in a better direction.")
        detail = "Le Chonk compared your description with the hidden photo"
    elif moment == "hint":
        user = context + HINT_STEPS[min(len(r.hints), MAX_HINTS - 1)]
        detail = f"Le Chonk looked at the hidden photo and gave hint {len(r.hints) + 1} of {MAX_HINTS}"
    else:
        result = "won" if r.won else ("gave up" if r.gave_up else "ran out of guesses")
        user = context + (f"The round is over: the player {result}. Now you may name what the photo shows. "
                          "Comment on their closest guess and what they missed.")
        detail = "Le Chonk looked at the photo and your guesses"
    fallback_key = moment if moment in ("intro", "hint", "end") else r.guesses[-1]["label"]
    if not MISTRAL_API_KEY:
        return FALLBACK[r.lang][fallback_key], [ev("system", "fallback", "No API key: Le Chonk used a prewritten line", 0)]
    try:
        out, ms = mistral.chat_json(system, user, image=IMAGES / f"{meta['id']}.jpg")
        line = str(out.get("line", "")).strip()
        if not line:
            raise RuntimeError(f"empty answer: {out}")
        return line, [ev("mistral-large-4", "write_line", f"{detail} ({mistral.chat_model})", ms)]
    except Exception as error:  # noqa: BLE001
        print(f"[chonk] {moment} failed → {error}")
        return FALLBACK[r.lang][fallback_key], [ev("system", "fallback", f"Mistral Large 4 didn't answer, so Le Chonk used a prewritten line ({str(error)[:120]})", 0)]


# ---------- API ----------

app = FastAPI(title="Hot / Cold")
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Events"],
)


@app.on_event("startup")
def _start() -> None:
    threading.Thread(target=startup, daemon=True).start()


class RoundIn(BaseModel):
    lang: str = "en"
    mode: str = "random"


class GuessIn(BaseModel):
    round_id: str
    text: str = ""
    image_id: str | None = None  # "looks like this one": guess with one of the hint photos


class ChonkIn(BaseModel):
    round_id: str
    moment: str = "guess"


class VoiceIn(BaseModel):
    text: str
    lang: str = "en"


@app.get("/")
def root() -> dict:
    return {"game": "Hot / Cold", "health": "/api/health", **STATE}


@app.get("/api/health")
def health() -> dict:
    return {"ok": True, **STATE, "total": TOTAL, "targets": len(TARGETS), "win_rank": WIN_RANK,
            "model": "mistral-multimodal-embed", "device": getattr(clip, "device", None), "api_key": bool(MISTRAL_API_KEY)}


@app.get("/api/img/{name}")
def image(name: str) -> FileResponse:
    if not re.fullmatch(r"[A-Za-z0-9_-]+(_t)?\.jpg", name) or not (IMAGES / name).exists():
        raise HTTPException(404, "No such photo.")
    return FileResponse(IMAGES / name, media_type="image/jpeg", headers={"Cache-Control": "public, max-age=86400"})


@app.post("/api/round")
def new_round(body: RoundIn) -> dict:
    require_ready()
    lang = body.lang if body.lang in ("en", "es") else "en"
    rid = f"r_{uuid.uuid4().hex[:12]}"
    r = Round(target=random.choice(TARGETS), lang=lang)
    rounds[rid] = r
    line, events = chonk_line(r, "intro")
    print(f"[round] {rid} target={META[r.target]['id']} ({about(META[r.target])[:60]})")
    return {"round_id": rid, "total": TOTAL, "max_guesses": MAX_GUESSES, "max_hints": MAX_HINTS, "win_rank": WIN_RANK,
            "intro": line, "mosaic": mosaic_for(r.target, "start"), "events": events}


@app.post("/api/guess")
def guess(body: GuessIn) -> dict:
    r = get_round(body.round_id)
    if r.over:
        raise HTTPException(409, "This round is over.")
    exclude = None
    if body.image_id:
        # Visual search: the query is a photo, not words.
        if body.image_id not in INDEX:
            raise HTTPException(422, "Unknown photo.")
        exclude = INDEX[body.image_id]
        if any(g.get("image_id") == body.image_id for g in r.guesses):
            raise HTTPException(422, "You already tried that photo.")
        q = VECS[exclude]
        entry = {"text": f"[photo] {about(META[exclude])[:80]}", "kind": "photo", "image_id": body.image_id,
                 "thumb": public(META[exclude])["thumb"]}
        embed_event = ev("clipstral", "embed_image", "Clipstral already had that photo as 1,024 numbers, so it searched with the photo itself", 0)
    else:
        text = body.text.strip()
        if not text or len(text) > 200:
            raise HTTPException(422, "Write between 1 and 200 characters.")
        if any(g["kind"] == "text" and g["text"].lower() == text.lower() for g in r.guesses):
            raise HTTPException(422, "You already tried that description.")
        t0 = time.perf_counter()
        with clip_lock:
            q = clip.embed_texts([text])[0].numpy()
        entry = {"text": text, "kind": "text"}
        embed_event = ev("clipstral", "embed_text", "Clipstral turned your description into 1,024 numbers",
                         round((time.perf_counter() - t0) * 1000))
    t1 = time.perf_counter()
    sims = VECS @ q
    if exclude is not None:
        sims[exclude] = -2.0  # the query photo doesn't compete with itself
    target_sim = sims[r.target]
    rank = int((sims > target_sim).sum()) + 1
    order = np.argsort(-sims)[:6].tolist()
    hints = [public(META[i]) for i in order if i != r.target and i != exclude][:5]
    search_ms = max(1, round((time.perf_counter() - t1) * 1000))
    label = label_for(rank)
    r.guesses.append({**entry, "rank": rank, "label": label})
    r.won = rank <= WIN_RANK
    return {
        "guess_number": len(r.guesses),
        "guesses_left": MAX_GUESSES - len(r.guesses),
        "rank": rank,
        "best_rank": min(g["rank"] for g in r.guesses),
        "total": TOTAL,
        "heat": heat_for(rank),
        "label": label,
        "won": r.won,
        "over": r.over,
        "hints": hints,
        "mosaic": mosaic_for(r.target, r.best_label),
        "events": [
            embed_event,
            ev("clipstral", "search", f"Compared it with {TOTAL:,} photos; the hidden one landed at #{rank:,} "
                                      f"(similarity {float(target_sim):.3f})", search_ms),
        ],
    }


@app.post("/api/give-up")
def give_up(body: ChonkIn) -> dict:
    r = get_round(body.round_id)
    r.gave_up = True
    return {"ok": True}


@app.post("/api/chonk")
def chonk(body: ChonkIn) -> dict:
    r = get_round(body.round_id)
    moment = body.moment if body.moment in ("guess", "hint", "end") else "guess"
    if moment == "guess" and not r.guesses:
        moment = "intro"
    if moment == "hint" and len(r.hints) >= MAX_HINTS:
        raise HTTPException(409, "No hints left.")
    line, events = chonk_line(r, moment)
    if moment == "hint":
        r.hints.append(line)
    return {"line": line, "events": events, "hints_left": MAX_HINTS - len(r.hints)}


@app.get("/api/reveal")
def reveal(round_id: str) -> dict:
    r = get_round(round_id)
    if not r.over:
        raise HTTPException(409, "The round isn't over yet.")
    squares = {"freezing": "🟦", "cold": "🟦", "warm": "🟨", "hot": "🟧", "burning": "🟥", "found": "🟩"}
    score = len(r.guesses) if r.won else "X"
    hints = f" · {len(r.hints)} hint{'s' if len(r.hints) != 1 else ''}" if r.hints else ""
    return {
        "target": public(META[r.target]),
        "guesses": [{k: g[k] for k in ("text", "rank", "label", "kind", "thumb") if k in g} for g in r.guesses],
        "won": r.won,
        "hints_used": len(r.hints),
        "share": f"Hot / Cold · {score}/{MAX_GUESSES}{hints}\n" + "".join(squares[g["label"]] for g in r.guesses),
        "events": [],
    }


@app.post("/api/voice")
def voice(body: VoiceIn) -> Response:
    """Not used by the UI right now (Le Chonk doesn't talk)."""
    if not MISTRAL_API_KEY or not body.text.strip():
        return Response(status_code=204)
    try:
        audio, mime, ms = mistral.speak(body.text[:300], body.lang if body.lang in ("en", "es") else "en")
    except Exception as error:  # noqa: BLE001
        print(f"[voice] {type(error).__name__}: {error}")
        return Response(status_code=204)
    return Response(content=audio, media_type=mime, headers={"X-Events": json.dumps([ev("voxtral", "tts", "Voxtral gave Le Chonk his voice", ms)])})


@app.post("/api/transcribe")
def transcribe(audio: UploadFile = File(...), lang: str = Form("en")) -> dict:
    if not MISTRAL_API_KEY:
        raise HTTPException(503, "Voice needs MISTRAL_API_KEY.")
    try:
        text, ms = mistral.transcribe(audio.file.read(), audio.filename or "guess.wav")
    except Exception as error:  # noqa: BLE001
        print(f"[transcribe] {error}")
        raise HTTPException(502, "Voxtral couldn't transcribe that. Try again or type it.") from error
    return {"text": text, "events": [ev("voxtral", "transcribe", f"Voxtral transcribed your voice: “{text}”", ms)]}


if __name__ == "__main__":
    host = "0.0.0.0" if PORT == 7860 else "127.0.0.1"
    print(f"[server] http://localhost:{PORT} · Ctrl+C to stop")
    uvicorn.run(app, host=host, port=PORT, log_level="warning")
