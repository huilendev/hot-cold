"""Hot / Cold backend. Serves docs/API.md.

    uv run server.py      → http://localhost:8000 (Mac)  ·  port 7860 on a Hugging Face Space

Clipstral runs in this process. Mistral Large 4 (Le Chonk) goes through the Mistral API.
On first boot in the cloud it builds the image bank from Open Images and saves it to a Hugging Face
dataset; later boots download it. The server answers /api/health right away and the game routes
return 503 with the build status until the bank is ready.
"""
from __future__ import annotations

import json
import os
import random
import re
import threading
import time
import unicodedata
import uuid
from dataclasses import dataclass, field

import numpy as np
import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from PIL import Image
from pydantic import BaseModel

import bank_store
import mistral
import targets as hidden
from config import (ALLOWED_ORIGINS, BANK, HERE, IMAGES, LABELS, MAX_GUESSES, MAX_HINTS, MISTRAL_API_KEY,
                    MOSAIC_COLS, MOSAIC_MAX, MOSAIC_STEP, PORT, ROUND_TTL_S, WIN_RANK)

# ---------- Startup: model and bank load in the background ----------

STATE = {"ready": False, "status": "Starting", "progress": 0.0}
META: list[dict] = []
VECS = np.zeros((0, 1024), dtype=np.float32)
INDEX: dict[str, int] = {}
TARGETS: dict[str, list[int]] = {"en": [], "fr": []}  # per language: photos whose short answer finds them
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


def targets_version() -> int:
    path = BANK / "targets.json"
    if not path.exists():
        return 0
    data = json.loads(path.read_text())
    return data.get("version", 0) if isinstance(data, dict) else 1


def is_unsplash() -> bool:
    """The local Unsplash bank is for internal testing only: it is never uploaded anywhere."""
    return any("unsplash" in str(m.get("base", "")) for m in META[:20])


CURATED = HERE / "curated.json"  # photos picked by hand on /curate: only these can be the hidden one
# CURATED_WHOLE_BANK=1 also drops every other photo, so the hand-picked ones are the whole game.
CURATED_WHOLE_BANK = os.environ.get("CURATED_WHOLE_BANK", "") == "1"
FIRST_IDS: list[str] = []  # photos already used as hidden ones before curating
FULL_META: list[dict] = []  # the whole bank, for the /curate page
REVIEW_MORE = int(os.environ.get("REVIEW_MORE", "800"))  # photos Mistral Large 4 checks per start to feed /curate


def review_more_photos() -> None:
    """Background, after the game is ready: Mistral Large 4 checks photos nobody looked at yet, so /curate has more
    to choose from. Non-animals first. Saved to the bank, so each photo is checked only once."""
    if not MISTRAL_API_KEY or REVIEW_MORE <= 0 or is_unsplash() or CURATED.exists():
        return  # with curated.json the photos are chosen: no more reviewing
    approved = sum(1 for m in FULL_META if (m.get("answer") or {}).get("en"))
    if approved >= 900:
        return

    def work() -> None:
        try:
            new = hidden.review_more(FULL_META, REVIEW_MORE, note=lambda m: ", ".join(m.get("labels", [])))
            if new:
                (BANK / "meta.json").write_text(json.dumps(FULL_META, ensure_ascii=False))
                bank_store.push()
                print("[review] saved: these photos won't be checked again")
        except Exception as error:  # noqa: BLE001
            print(f"[review] failed: {error}")

    threading.Thread(target=work, daemon=True).start()


def load_bank() -> None:
    global META, VECS, INDEX, TARGETS, TOTAL, FIRST_IDS, FULL_META
    META = json.loads((BANK / "meta.json").read_text())
    VECS = np.load(BANK / "vectors.f16.npy").astype(np.float32)
    INDEX = {m["id"]: i for i, m in enumerate(META)}
    data = json.loads((BANK / "targets.json").read_text()) if (BANK / "targets.json").exists() else None
    ids = (data.get("en") or []) if isinstance(data, dict) else (data or [])
    # For /curate: first the photos already used as hidden ones, then every other photo Mistral Large 4
    # judged clear and gave a short answer (they only missed the old "the answer must rank it top 4" test).
    FIRST_IDS = [i for i in ids if i in INDEX]
    FULL_META = META  # the whole bank, before any curating (more answers land here while /curate is open)
    if CURATED.exists():
        picked = set(json.loads(CURATED.read_text()))
        keep = [i for i, m in enumerate(META) if m["id"] in picked]
        if len(keep) >= 20 and CURATED_WHOLE_BANK:
            # Hand-picked photos are the whole game: the hidden photo and every photo it hides among.
            META = [META[i] for i in keep]
            VECS = VECS[keep]
            INDEX = {m["id"]: i for i, m in enumerate(META)}
            TOTAL = len(META)
            TARGETS = {lang: list(range(TOTAL)) for lang in LANGS}
            print(f"[bank] curated: {TOTAL} hand-picked photos, the whole game")
            return
        if len(keep) >= 20:
            # Default: only the hand-picked photos can be hidden, but they still hide among the whole bank,
            # so Clipstral keeps plenty of look-alikes to show and the temperature stays fine-grained.
            TOTAL = len(META)
            TARGETS = {lang: keep for lang in LANGS}
            print(f"[bank] {TOTAL} photos; curated: {len(keep)} hand-picked ones can be the hidden one")
            return
        print(f"[bank] curated.json has only {len(keep)} photos from this bank; ignoring it")
    TOTAL = len(META)
    if isinstance(data, dict):  # a language without its own list (French on older banks) uses the English one
        TARGETS = {lang: [INDEX[i] for i in (data.get(lang) or data.get("en", [])) if i in INDEX] for lang in LANGS}
    elif isinstance(data, list):  # older banks: one list for every language
        TARGETS = {lang: [INDEX[i] for i in data if i in INDEX] for lang in LANGS}
    else:
        found = findable_from_descriptions()
        TARGETS = {lang: list(found) for lang in LANGS}
    print(f"[bank] {TOTAL} photos; can be the hidden one: {len(TARGETS['en'])} in English, {len(TARGETS['fr'])} in French")


def choose_targets() -> None:
    """Le Chonk picks hidden photos with a simple answer. The game opens once a few are ready; the rest keep coming."""
    first = threading.Event()
    live: dict[str, list[int]] = {lang: [] for lang in hidden.LANGS}

    def found(lang: str, i: int) -> None:
        live[lang].append(i)
        if min(len(v) for v in live.values()) >= 12 and not first.is_set():
            TARGETS.update(live)  # same lists: they keep growing while people play
            for lang in LANGS:
                if lang not in live:
                    TARGETS[lang] = live["en"]
            first.set()

    def work() -> None:
        try:
            note = (lambda m: m.get("description", "")) if is_unsplash() else (lambda m: ", ".join(m.get("labels", [])))
            result = hidden.choose(clip, META, VECS, progress, on_found=found, note=note)
            if min(len(result[lang]) for lang in hidden.LANGS) >= 12:
                (BANK / "meta.json").write_text(json.dumps(META, ensure_ascii=False))
                (BANK / "targets.json").write_text(json.dumps(result))
                if not is_unsplash():
                    bank_store.push()
                TARGETS.update({lang: [INDEX[i] for i in (result.get(lang) or result["en"])] for lang in LANGS})
                print("[targets] saved: next starts skip this step")
            else:
                print("[targets] too few hidden photos found; keeping the previous ones")
        except Exception as error:  # noqa: BLE001
            print(f"[targets] failed: {error}")
        finally:
            first.set()
            STATE["status"] = "Ready"

    progress("Choosing hidden photos with a simple answer (only the first time)", 0.8)
    threading.Thread(target=work, daemon=True).start()
    first.wait()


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
        if targets_version() < hidden.VERSION and MISTRAL_API_KEY and not CURATED.exists():
            choose_targets()  # reuses the photos and vectors already on disk
        STATE.update(ready=True, status=STATE["status"] if STATE["status"].startswith("Choosing") else "Ready", progress=1.0)
        review_more_photos()
    except Exception as error:  # noqa: BLE001
        STATE.update(status=f"Failed: {error}")
        print(f"[startup] failed: {error}")
        raise


def require_ready() -> None:
    if not STATE["ready"]:
        raise HTTPException(503, f"The game is getting ready: {STATE['status']}")


# ---------- Helpers ----------

SYSTEM = (HERE / "prompts" / "chonk.txt").read_text()
LANGS = ("en", "fr")
LANG_NAME = {"en": "English", "fr": "French (use tu, simple everyday words)"}
TEMP_WORD = {
    "en": {"freezing": "freezing", "cold": "cold", "warm": "warm", "hot": "hot", "burning": "burning", "found": "found it"},
    "fr": {"freezing": "glacial", "cold": "froid", "warm": "tiède", "hot": "chaud", "burning": "brûlant", "found": "trouvé"},
}
CATEGORY_FR = {"an animal": "un animal", "food": "de la nourriture", "a plant": "une plante", "an object": "un objet",
               "a vehicle": "un véhicule", "a building": "un bâtiment", "a landscape": "un paysage"}


# Le Chonk's first line: "I hid a photo of …". Drinks are filed as food, so food says "or a drink".
INTRO_OF = {"an animal": ("an animal", "d'un animal"), "food": ("food or a drink", "de nourriture ou de boisson"),
            "a plant": ("a plant", "d'une plante"), "an object": ("an object", "d'un objet"),
            "a vehicle": ("a vehicle", "d'un véhicule"), "a building": ("a building", "d'un bâtiment"),
            "a landscape": ("a landscape", "d'un paysage")}


def L(lang: str, en: str, fr: str) -> str:
    """Event texts for the How it works panel, in the player's language."""
    return fr if lang == "fr" else en


def n(x: int, lang: str) -> str:
    return f"{x:,}".replace(",", "\u202f" if lang == "fr" else ",")

# Raw closeness (log of the rank) → the heat the player sees. Stricter than linear on the low end, so a word that
# only shares colors with the photo isn't "warm". With 2,400 photos: cold = top ~500, warm = top ~70,
# hot = top ~20, burning = top ~7. The labels in config.LABELS sit at 0.1 / 0.25 / 0.5 / 0.75 of this scale.
HEAT_CURVE = [(0.0, 0.0), (0.20, 0.10), (0.454, 0.25), (0.615, 0.50), (0.75, 0.75), (1.0, 1.0)]


def heat_for(rank: int) -> float:
    if rank <= WIN_RANK:
        return 1.0
    raw = float(1 - np.log(rank) / np.log(TOTAL))
    for (x0, y0), (x1, y1) in zip(HEAT_CURVE, HEAT_CURVE[1:]):
        if raw <= x1:
            return round(y0 + (max(raw, x0) - x0) * (y1 - y0) / (x1 - x0), 3)
    return 1.0


def label_for(rank: int) -> str:
    if rank <= WIN_RANK:
        return "found"
    heat = heat_for(rank)
    for floor, name in LABELS:
        if heat >= floor:
            return name
    return "freezing"


def mosaic_for(idx: int, label: str, guesses: int = 0) -> dict:
    cols = min(MOSAIC_MAX, max(MOSAIC_COLS[label], MOSAIC_COLS["start"] + MOSAIC_STEP * guesses))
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


def answer_of(m: dict, lang: str) -> str:
    """The short answer in the player's language. French on older banks: the first name Le Chonk listed."""
    answers = m.get("answer") or {}
    if answers.get(lang):
        return answers[lang]
    listed = (m.get("accepted") or {}).get(lang)
    return (listed[0] if listed else "") or answers.get("en") or m.get("caption") or ""


def core_of(m: dict, lang: str) -> str:
    """The thing itself, without this photo's details: "laptop" for "stack of laptops". Le Chonk's clues are about this."""
    return (m.get("core") or {}).get(lang) or answer_of(m, lang)


GROUP_CATEGORY = {"animals": "an animal", "food": "food", "objects": "an object", "vehicles": "a vehicle",
                  "plants": "a plant", "places": "a building"}  # Open Images groups, when Mistral gave no category


def category_of(m: dict, lang: str) -> str:
    cats = m.get("category") or {}
    if cats.get(lang):
        return cats[lang]
    en = cats.get("en") or GROUP_CATEGORY.get(m.get("group", ""), "")
    return CATEGORY_FR.get(en, "") if lang == "fr" else en


STOPWORDS = {"the", "an", "of", "with", "and", "in", "on", "is", "it", "its", "some",
             "le", "la", "les", "un", "une", "des", "de", "du", "d", "l", "et", "en", "au", "aux", "avec", "c", "est",
             "el", "los", "las", "una", "del", "con", "y", "al", "a"}


def words(text: str) -> set[str]:
    """Lowercase, no accents, no articles, singular: 'Las lanas' → {'lana'}."""
    text = unicodedata.normalize("NFKD", text.lower())
    text = "".join(c for c in text if not unicodedata.combining(c))
    out = set()
    for w in re.findall(r"[a-zñ]+", text):
        if w in STOPWORDS:
            continue
        if len(w) > 4 and w.endswith("es") and w[-3] not in "aeiou":
            w = w[:-2]
        elif len(w) > 3 and w.endswith("s"):
            w = w[:-1]
        out.add(w)
    return out


ACCEPT_SYSTEM = """A player must name what a hidden photo shows. You get the correct answer (in English).
First, "core": the general name of the main thing, in {language}, without details of this particular photo ("laptop" for "stack of laptops", "dog" for "white dog").
Then "accepted": in {language}, the names that should count as correct: the most common name first, then the core name, synonyms and regional variants.
Include the everyday name one level more general that people would say ("pasta" and "noodles" for "baked ziti", "dog" for "golden retriever").
Not the very broad words ("object", "thing", "animal", "food"), no different things, no colors alone.
Examples in English: for "ball of yarn": ["ball of yarn", "yarn", "wool", "ball of wool"]; for "baked ziti": ["baked ziti", "ziti", "pasta", "pasta bake", "noodles"].
3 to 10 items, lowercase, each 1 to 3 words. Return only JSON: {{"core": "...", "accepted": ["..."]}}"""
_accept_jobs: dict[tuple[str, str], threading.Thread] = {}


def _make_accepted(m: dict, lang: str) -> None:
    english = (m.get("answer") or {}).get("en") or m.get("caption") or ""
    own = (m.get("answer") or {}).get(lang, "")
    if not english or not MISTRAL_API_KEY:
        return
    try:
        out, ms, thinking = mistral.chat_json_full(ACCEPT_SYSTEM.format(language="French" if lang == "fr" else "English"),
                                                   f'Correct answer: "{english}"', timeout=30)
        items = [str(x).strip().lower() for x in out.get("accepted", []) if str(x).strip()]
    except Exception as error:  # noqa: BLE001
        print(f"[accept] failed: {str(error)[:120]}")
        return
    core = str(out.get("core", "")).strip().lower()
    names = list(dict.fromkeys([x for x in [own.lower(), *items, core] if x]))[:12]
    if names:
        m.setdefault("accepted", {})[lang] = names
        if core:
            m.setdefault("core", {})[lang] = core
        m.setdefault("accepted_info", {})[lang] = {"ms": ms, "thinking": thinking}
        print(f"[accept] {english!r} in {lang}: {names}")


def prepare_accepted(m: dict, lang: str) -> None:
    """Starts writing the list of correct names in the background as soon as the round starts."""
    key = (m["id"], lang)
    if lang in m.get("accepted", {}) or (key in _accept_jobs and _accept_jobs[key].is_alive()):
        return
    _accept_jobs[key] = threading.Thread(target=_make_accepted, args=(m, lang), daemon=True)
    _accept_jobs[key].start()


def names_it(text: str, m: dict, lang: str) -> str | None:
    """Returns the accepted name the guess contains ('lana roja' contains 'lana'), or None."""
    job = _accept_jobs.get((m["id"], lang))
    if job:
        job.join(timeout=15)
    accepted = m.get("accepted", {}).get(lang) or [answer_of(m, lang)]
    said = words(text)
    for name in accepted:
        need = words(name)
        if need and need <= said:
            return name
    return None


JUDGE_SYSTEM = """A player is guessing what a hidden photo shows. Decide if the guess names the same thing as the answer. The guess can be in English or French.
Be generous, it's a casual game. Counts: synonyms, regional names, the main noun alone, a more specific name of the same thing,
and the everyday name one level more general ("dog", "puppy" or "samoyed" for "white dog"; "pasta" or "noodles" for "baked ziti";
"car" for "sedan"; "yarn" or "laine" for "ball of yarn"). Ignore spelling mistakes ("fetuchini", "sandwhich").
Doesn't count: a different thing, even if it looks alike ("polar bear" or "wolf" for "white dog"; "cat" for "dog"),
and only the very broad words ("animal", "food", "thing", "object", "plant", "vehicle").
Return only JSON: {"same": true} or {"same": false}"""


def judge(text: str, m: dict, lang: str) -> tuple[str | None, dict | None]:
    """For close guesses the list didn't cover: Mistral Large 4 decides if it's the same thing.
    Returns (the accepted name or None, an event for the How it works panel)."""
    answer = answer_of(m, lang)
    if not answer or not MISTRAL_API_KEY:
        return None, None
    try:
        out, ms, thinking = mistral.chat_json_full(JUDGE_SYSTEM, f'Answer: "{answer}". Guess: "{text}".', timeout=20)
    except Exception as error:  # noqa: BLE001
        print(f"[judge] failed: {str(error)[:120]}")
        return None, None
    same = out.get("same") is True
    print(f"[judge] {text!r} for {answer!r}: {'same thing' if same else 'not it'}")
    event = ev("mistral-large-4", "judge",
               L(lang, f"Your guess was close, so it checked whether “{text}” names the hidden photo",
                 f"Ta réponse était proche, alors il a vérifié si « {text} » nomme la photo cachée"),
               ms, thinking=redact(thinking, m),
               output=L(lang, "Same thing: you found it", "C'est la même chose : trouvé") if same
               else L(lang, "Not the same thing", "Ce n'est pas la même chose"))
    if same:
        m.setdefault("accepted", {}).setdefault(lang, [answer]).append(text.lower())
        return text.lower(), event
    return None, event


def secret_words(m: dict) -> set[str]:
    names = [*(m.get("answer") or {}).values(), m.get("caption") or "",
             *[x for v in (m.get("accepted") or {}).values() for x in v]]
    return {w for name in names for w in words(name) if len(w) >= 3}


def redact(text: str, m: dict) -> str:
    """While the round is on, the model's thinking is shown with the answer blacked out."""
    if not text:
        return ""
    secret = secret_words(m)
    return re.sub(r"[^\W\d_]+", lambda x: "▇▇▇" if words(x.group(0)) & secret else x.group(0), text)


def shape_clue(answer: str, lang: str) -> str:
    """'Two words, the first starts with R': the last hint, computed so it's always right."""
    parts = answer.split()
    if not parts:
        return ""
    if lang == "fr":
        count = {1: "un mot", 2: "deux mots", 3: "trois mots"}.get(len(parts), f"{len(parts)} mots")
        return f"C'est {count} et ça commence par {parts[0][0].upper()}."
    count = {1: "one word", 2: "two words", 3: "three words"}.get(len(parts), f"{len(parts)} words")
    return f"It's {count} and it starts with {parts[0][0].upper()}."


def ev(model: str, step: str, detail: str, ms: int, *, thinking: str = "", output: str = "",
       images: list[dict] | None = None, link: dict | None = None) -> dict:
    """One turn in the How it works panel: which model, what it did, what it thought, what came out."""
    out = {"model": model, "step": step, "detail": detail, "ms": ms}
    if thinking:
        out["thinking"] = thinking[:4000]
    if output:
        out["output"] = output
    if images:
        out["images"] = images
    if link:
        out["link"] = link
    return out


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
        if not self.guesses:
            return "start"
        return max((g["label"] for g in self.guesses), key=LABEL_ORDER.index)


rounds: dict[str, Round] = {}
LABEL_ORDER = ["freezing", "cold", "warm", "hot", "burning", "found"]
JUDGE_RANK = 150  # guesses this close that the list didn't cover go to Mistral Large 4 to decide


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
        "intro": "I hid a photo. Tell me what it is.",
        "freezing": "Freezing. Try a completely different idea.",
        "cold": "Cold. Think about what it could be.",
        "warm": "Warm. Something in there is right.",
        "hot": "Hot. Say it simpler.",
        "burning": "Burning. You almost have it.",
        "found": "Found it. I'm almost impressed.",
        "hint": "Think about what it's used for.",
        "end": "Good game. Another one?",
    },
    "fr": {
        "intro": "J'ai caché une photo. Dis-moi ce que c'est.",
        "freezing": "Glacial. Essaie une tout autre idée.",
        "cold": "Froid. Réfléchis à ce que ça pourrait être.",
        "warm": "Tiède. Il y a du vrai là-dedans.",
        "hot": "Chaud. Dis-le plus simplement.",
        "burning": "Brûlant. Tu y es presque.",
        "found": "Trouvé. Je suis presque impressionné.",
        "hint": "Pense à quoi ça sert.",
        "end": "Bien joué. On en refait une ?",
    },
}

# Hints go from vague to clear, one fact each. The start of the round gives only the category.
HINT_STEPS = [
    "Give hint 1 of 3, a vague one: only where it lives, where it's usually found or when people use it. "
    "Not what it does, not how it looks. Example for a crab: \"It lives near the sea.\"",
    "Give hint 2 of 3, clearer: one thing it does or what it's used for. Just one, not two. "
    "Example for a crab: \"It walks sideways.\"",
    "Give hint 3 of 3, the strongest: say exactly this sentence and nothing else: \"{shape}\"",
]
FALLBACK_HINTS = {
    "en": ["Think about what it's used for.", "It's {category}. Say it the way you'd say it to a friend.", "{shape}"],
    "fr": ["Pense à quoi ça sert.", "C'est {category}. Dis-le comme tu le dirais à un ami.", "{shape}"],
}


def chonk_line(r: Round, moment: str) -> tuple[str, list[dict]]:
    system = SYSTEM.format(total=f"{TOTAL:,}", language=LANG_NAME[r.lang])
    meta = META[r.target]
    temp = TEMP_WORD[r.lang]
    history = "\n".join(
        (f'{i + 1}. "{g["text"]}"' if g.get("kind") != "photo" else f"{i + 1}. picked a similar-looking photo")
        + f' → {temp[g["label"]]}'
        for i, g in enumerate(r.guesses)) or "(no guesses yet)"
    given = "\n".join(f"- {h}" for h in r.hints) or "(none yet)"
    answer, category = answer_of(meta, r.lang), category_of(meta, r.lang)
    core = core_of(meta, r.lang)
    context = ((f'The thing to find: "{core}"' + (f" (category: {category})" if category else "")
                + (f'. This photo shows "{answer}", but your clues are about the thing in general, never about this photo' if answer != core
                   else ". Your clues are about the thing in general, never about this particular photo")
                + ". Never say it, any word of it, or an obvious synonym before the round is over.\n") if answer
               else f"What the photo shows (never quote it): {about(meta)}\n")
    context += f"\nPlayer's guesses so far, oldest first:\n{history}\n\nClues you already gave:\n{given}\n\n"
    if moment == "intro":
        # Fixed line, no model: only the category, so the player knows where to start. Hints come on request.
        en_cat = (meta.get("category") or {}).get("en") or GROUP_CATEGORY.get(meta.get("group", ""), "")
        of = INTRO_OF.get(en_cat)
        line = (L(r.lang, f"I hid a photo of {of[0]}. What is it?", f"J'ai caché une photo {of[1]}. C'est quoi ?") if of
                else L(r.lang, "I hid a photo. What is it?", "J'ai caché une photo. C'est quoi ?"))
        return line, [ev("system", "intro",
                         L(r.lang, "Le Chonk's first line only says the category. Hints come from Mistral Large 4 when you ask",
                           "La première phrase de Le Chonk dit seulement la catégorie. Les indices viennent de Mistral Large 4 quand tu les demandes"),
                         0, output=line)]
    if moment == "guess":
        last = r.guesses[-1]
        said = "picked a similar-looking photo" if last.get("kind") == "photo" else f'said "{last["text"]}"'
        late = len(r.guesses) >= 4 and r.best_label not in ("hot", "burning", "found")
        early = len(r.guesses) <= 3
        user = context + (f"The player just {said}. The game says: {temp[last['label']]}. "
                          f"React in one short sentence. Start with \"{temp[last['label']].capitalize()}\". "
                          "Then compare their guess with the answer: one thing they have in common, or one way they differ "
                          "(for \"bear\" when the answer is a dog: \"furry like a bear, but much friendlier\"). "
                          + ("Keep it subtle: no clue that alone gives the answer away (for a dog, don't say it barks)." if early
                             else "You can be clearer now, but still don't say the answer.")
                          + (" They're stuck: give a clear riddle about what it's used for or how people live with it." if late else ""))
        detail = L(r.lang, "Le Chonk compared your guess with the answer", "Le Chonk a comparé ta réponse avec la solution")
    elif moment == "hint":
        user = context + HINT_STEPS[min(len(r.hints), MAX_HINTS - 1)].format(shape=shape_clue(core, r.lang))
        detail = L(r.lang, f"Le Chonk read the answer and wrote hint {len(r.hints) + 1} of {MAX_HINTS}",
                   f"Le Chonk a lu la réponse et a écrit l'indice {len(r.hints) + 1} sur {MAX_HINTS}")
    else:
        result = "won" if r.won else ("gave up" if r.gave_up else "ran out of guesses")
        user = context + (f"The round is over: the player {result}. Now you may say what it was. "
                          "One short sentence about their closest guess.")
        detail = L(r.lang, "Round over: Le Chonk read your guesses and wrote his last line",
                   "Partie finie : Le Chonk a lu tes réponses et a écrit sa dernière phrase")
    fallback_key = moment if moment in ("intro", "hint", "end") else r.guesses[-1]["label"]
    fallback = FALLBACK[r.lang][fallback_key]
    if moment == "intro" and category:
        fallback = L(r.lang, f"I hid a photo. It's {category}.", f"J'ai caché une photo. C'est {category}.")
    if moment == "hint" and answer:
        step = FALLBACK_HINTS[r.lang][min(len(r.hints), MAX_HINTS - 1)]
        fallback = step.format(category=category or L(r.lang, "something everyday", "un objet du quotidien"),
                               shape=shape_clue(core, r.lang))
    fallback_detail = L(r.lang, "Mistral Large 4 didn't answer in time, so Le Chonk used a prewritten line",
                        "Mistral Large 4 n'a pas répondu à temps, alors Le Chonk a utilisé une phrase toute prête")
    if not MISTRAL_API_KEY:
        return fallback, [ev("system", "fallback", fallback_detail, 0, output=fallback)]
    try:
        out, ms, thinking = mistral.chat_json_full(system, user)  # text only: quicker, and no clues about this exact photo
        line = str(out.get("line", "")).strip()
        if not line:
            raise RuntimeError(f"empty answer: {out}")
        if moment != "end":
            thinking = redact(thinking, meta)
        return line, [ev("mistral-large-4", "write_line", detail, ms, thinking=thinking, output=line)]
    except Exception as error:  # noqa: BLE001
        print(f"[chonk] {moment} failed → {error}")
        return fallback, [ev("system", "fallback", fallback_detail, 0, output=fallback)]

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



@app.get("/")
def root() -> dict:
    return {"game": "Hot / Cold", "health": "/api/health", **STATE}


@app.get("/api/health")
def health() -> dict:
    return {"ok": True, **STATE, "total": TOTAL, "targets": {lang: len(v) for lang, v in TARGETS.items()}, "win_rank": WIN_RANK,
            "model": "mistral-multimodal-embed", "device": getattr(clip, "device", None), "api_key": bool(MISTRAL_API_KEY)}


@app.get("/api/candidates")
def candidates() -> dict:
    """For the /curate page: every photo that can be hidden, with its answer, and which ones are curated now."""
    require_ready()
    picked = set(json.loads(CURATED.read_text())) if CURATED.exists() else set()
    first = set(FIRST_IDS)
    by_id = {m["id"]: m for m in FULL_META}
    photos = [dict(by_id[i], _extra=False) for i in FIRST_IDS if i in by_id] + [
        dict(m, _extra=True) for m in FULL_META if (m.get("answer") or {}).get("en") and m["id"] not in first]
    return {"curated": sorted(picked), "photos": [
        {"id": m["id"], "thumb": public(m)["thumb"], "url": public(m)["url"],
         "answer": (m.get("answer") or {}).get("en") or m.get("caption") or "",
         "category": (m.get("category") or {}).get("en", ""), "extra": m.get("_extra", False)}
        for m in photos]}


@app.get("/api/img/{name}")
def image(name: str) -> FileResponse:
    if not re.fullmatch(r"[A-Za-z0-9_-]+(_t)?\.jpg", name) or not (IMAGES / name).exists():
        raise HTTPException(404, "No such photo.")
    return FileResponse(IMAGES / name, media_type="image/jpeg", headers={"Cache-Control": "public, max-age=86400"})


@app.post("/api/round")
def new_round(body: RoundIn) -> dict:
    require_ready()
    lang = body.lang if body.lang in LANGS else "en"
    rid = f"r_{uuid.uuid4().hex[:12]}"
    r = Round(target=random.choice(TARGETS.get(lang) or list(range(TOTAL))), lang=lang)
    rounds[rid] = r
    prepare_accepted(META[r.target], lang)
    t0 = time.perf_counter()
    mosaic = mosaic_for(r.target, "start")
    pixel_ms = max(1, round((time.perf_counter() - t0) * 1000))
    line, events = chonk_line(r, "intro")
    print(f"[round] {rid} target={META[r.target]['id']} (answer: {answer_of(META[r.target], 'en') or about(META[r.target])[:60]})")
    game = [
        ev("system", "pick", L(lang, f"Picked one of the {n(len(TARGETS.get(lang) or []), lang)} photos that can be hidden, at random",
                               f"A choisi au hasard une des {n(len(TARGETS.get(lang) or []), lang)} photos qui peuvent être cachées"), 0),
        pixel_event(mosaic, pixel_ms, lang),
    ]
    return {"round_id": rid, "total": TOTAL, "max_guesses": MAX_GUESSES, "max_hints": MAX_HINTS, "win_rank": WIN_RANK,
            "intro": line, "mosaic": mosaic, "events": game + events}


def pixel_event(mosaic: dict, ms: int, lang: str, sharper: bool = False) -> dict:
    size = f"{mosaic['cols']} × {mosaic['rows']}"
    return ev("system", "pixelate",
              L(lang, f"{'Sharpened' if sharper else 'Pixelated'} the photo: {size} squares. Plain code, no model. "
                      "Only the colors reach your browser, so the real photo can't be peeked at",
                f"A {'affiné' if sharper else 'pixelisé'} la photo : {size} carrés. Du code simple, sans modèle. "
                "Seules les couleurs arrivent dans ton navigateur, la vraie photo reste cachée"), ms)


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
        embed_event = ev("clipstral", "embed_image",
                         L(r.lang, "It already had that photo as 1,024 numbers, so it searched with the photo itself",
                           "Il avait déjà cette photo en 1 024 nombres, alors il a cherché avec la photo elle-même"), 0,
                         images=[public(META[exclude])])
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
        embed_event = ev("clipstral", "embed_text",
                         L(r.lang, f"Turned “{text}” into 1,024 numbers that capture its meaning",
                           f"A transformé « {text} » en 1 024 nombres qui capturent son sens"),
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
    # Clipstral's rank says how close you are; you win by naming the thing.
    # "lana" for "ovillo de lana" wins even if the photo is far down; "oso polar" for a white dog doesn't, even at #7.
    named, judge_event, list_hit = None, None, False
    if entry["kind"] == "text":
        named = names_it(entry["text"], META[r.target], r.lang)
        list_hit = bool(named)
        if not named and rank <= JUDGE_RANK:
            named, judge_event = judge(entry["text"], META[r.target], r.lang)
    label = "found" if named else label_for(rank)
    if label == "found" and not named:
        label = "burning"  # very close, but not the thing
    r.guesses.append({**entry, "rank": rank, "label": label})
    r.won = bool(named)
    t3 = time.perf_counter()
    mosaic = mosaic_for(r.target, "found" if r.won else r.best_label, len(r.guesses))
    pixel_ms = max(1, round((time.perf_counter() - t3) * 1000))
    return {
        "guess_number": len(r.guesses),
        "guesses_left": MAX_GUESSES - len(r.guesses),
        "rank": rank,
        "best_rank": min(g["rank"] for g in r.guesses),
        "total": TOTAL,
        "heat": 1.0 if named else min(heat_for(rank), 0.95),
        "label": label,
        "won": r.won,
        "over": r.over,
        "hints": hints,
        "mosaic": mosaic,
        "events": [
            embed_event,
            ev("clipstral", "search",
               L(r.lang, f"Lined up all {n(TOTAL, r.lang)} photos by how close their numbers are to yours. These came first:",
                 f"A classé les {n(TOTAL, r.lang)} photos selon la proximité de leurs nombres avec les tiens. Celles-ci arrivent en tête :"),
               search_ms, images=hints,
               output=L(r.lang, f"The hidden photo is #{n(rank, r.lang)} of {n(TOTAL, r.lang)} (similarity {float(target_sim):.3f})",
                        f"La photo cachée est n° {n(rank, r.lang)} sur {n(TOTAL, r.lang)} (similarité {float(target_sim):.3f})")),
            *([ev("mistral-large-4", "accept",
                  L(r.lang, "At the start of the round it wrote the names that count as correct. Your guess contains one",
                    "Au début de la partie, il a écrit les noms qui comptent comme bons. Ta réponse en contient un"), 0,
                  output=L(r.lang, "On the list: you found it", "Dans la liste : trouvé"))] if list_hit else []),
            *([judge_event] if judge_event else []),
            pixel_event(mosaic, pixel_ms, r.lang, sharper=True),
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
        "answer": answer_of(META[r.target], r.lang),
        "hints_used": len(r.hints),
        "share": f"Hot / Cold · {score}/{MAX_GUESSES}{hints}\n" + "".join(squares[g["label"]] for g in r.guesses),
        "events": reveal_events(r),
    }


def reveal_events(r: Round) -> list[dict]:
    m = META[r.target]
    out = []
    credit = m.get("credit") or {}
    if credit.get("name"):
        out.append(ev("system", "credit", L(r.lang, f"Photo by {credit['name']}, shared under a Creative Commons license",
                                            f"Photo de {credit['name']}, partagée sous licence Creative Commons"), 0,
                      link={"url": credit.get("url", ""), "text": credit["name"]}))
    names = (m.get("accepted") or {}).get(r.lang)
    if not names:
        return out
    info = (m.get("accepted_info") or {}).get(r.lang, {})
    return out + [ev("mistral-large-4", "accept",
               L(r.lang, "When the round started, it wrote the names that count as correct (shown now that it's over)",
                 "Au début de la partie, il a écrit les noms qui comptent comme bons (affichés maintenant que c'est fini)"),
               info.get("ms", 0), thinking=info.get("thinking", ""), output=", ".join(names))]


if __name__ == "__main__":
    host = "0.0.0.0" if PORT == 7860 else "127.0.0.1"
    print(f"[server] http://localhost:{PORT} · Ctrl+C to stop")
    uvicorn.run(app, host=host, port=PORT, log_level="warning")
