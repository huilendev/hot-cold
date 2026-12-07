"""Which photos can be the hidden one.

Mistral Large 4 looks at each candidate and keeps only photos with one clear, everyday subject
(an animal, a food, an object...) and writes the short answer a player would type, in English and French
("bouquet de fleurs"). Clipstral then checks that this short answer really finds the photo near the top.
So every hidden photo is one you can find by saying something simple.
"""
from __future__ import annotations

import random
import threading
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor

import numpy as np

from config import IMAGES, SELECT_RANK, TARGETS_WANTED

VERSION = 3  # bump to make every bank choose its hidden photos again
LANGS = ("en", "fr")

SYSTEM = """You help build a guessing game: players find a hidden photo by describing it in a few words.
Decide if this photo is a good hidden photo. Good: one clear, concrete, everyday main subject that most people would name in 1 to 3 words (an animal, a food, an object, a vehicle, a plant, a building, a landscape).
Be strict: someone must recognize the subject in one second, even in a tiny, blurry version of the photo. When in doubt, it's not good.
Not good: aerial, drone or top-down views; people or faces as the main subject; crowds; text or screenshots; abstract, artsy or unusual angles; extreme close-ups; textures and patterns; busy scenes with no clear subject; night shots too dark to read.
If it's good, write the answer the way a player would type it: the most common everyday name, 1 to 3 words, no brands, add one detail only if it's essential. Write it in English and in French, plus its category, picked from this list only: an animal / un animal, food / de la nourriture, a plant / une plante, an object / un objet, a vehicle / un véhicule, a building / un bâtiment, a landscape / un paysage.
Examples:
{"good": true, "en": "bouquet of flowers", "fr": "bouquet de fleurs", "category_en": "a plant", "category_fr": "une plante"}
{"good": true, "en": "red car", "fr": "voiture rouge", "category_en": "a vehicle", "category_fr": "un véhicule"}
{"good": false}
Return only JSON."""


def wanted_for(total: int) -> int:
    return min(TARGETS_WANTED, max(40, total // 12))


def choose(clip, meta: list[dict], vecs: np.ndarray, progress: Callable[[str, float], None],
           on_found: Callable[[str, int], None] = lambda lang, i: None,
           note: Callable[[dict], str] = lambda m: "") -> dict:
    """Returns {"version": 2, "en": [ids], "fr": [ids]} and writes m["answer"] / m["category"] into meta."""
    import mistral

    wanted = wanted_for(len(meta))
    order = list(range(len(meta)))
    random.Random(7).shuffle(order)
    keep: dict[str, list[str]] = {lang: [] for lang in LANGS}
    lock = threading.Lock()
    seen = {"checked": 0, "good": 0, "failed": 0}

    def enough() -> bool:
        return min(len(v) for v in keep.values()) >= wanted

    def check(i: int) -> None:
        if enough():
            return
        extra = note(meta[i])
        user = "Is this a good hidden photo?" + (f"\nWhat the photo's source says about it: {extra}" if extra else "")
        try:
            out, _ = mistral.chat_json(SYSTEM, user, image=IMAGES / f"{meta[i]['id']}.jpg")
        except Exception as error:  # noqa: BLE001
            with lock:
                seen["failed"] += 1
            print(f"[targets] Mistral Large 4 failed on one photo: {str(error)[:120]}")
            return
        answer = {lang: str(out.get(lang, "")).strip().strip(".").lower() for lang in LANGS}
        ok = bool(out.get("good")) and all(answer.values()) and all(len(a.split()) <= 4 for a in answer.values())
        with lock:
            meta[i]["checked"] = True
            seen["checked"] += 1
            if ok:
                seen["good"] += 1
                sims = clip.embed_texts([answer[lang] for lang in LANGS]).numpy() @ vecs.T
                ranks = {lang: int((sims[k] > sims[k][i]).sum()) + 1 for k, lang in enumerate(LANGS)}
                meta[i]["answer"] = answer
                meta[i]["category"] = {lang: str(out.get(f"category_{lang}", "")).strip() for lang in LANGS}
                meta[i]["answer_rank"] = ranks
                for lang in LANGS:
                    if ranks[lang] <= SELECT_RANK:
                        keep[lang].append(meta[i]["id"])
                        on_found(lang, i)
            if seen["checked"] % 10 == 0:
                done = min(len(v) for v in keep.values())
                progress(f"Choosing hidden photos with a simple answer ({done}/{wanted})", 0.8 + 0.19 * min(1, done / wanted))

    with ThreadPoolExecutor(6) as pool:
        list(pool.map(check, order[: wanted * 8]))
    print(f"[targets] checked {seen['checked']} photos ({seen['failed']} failed): {seen['good']} have one clear subject; "
          f"hidden-photo candidates: {len(keep['en'])} in English, {len(keep['fr'])} in French")
    return {"version": VERSION, **keep}


# Groups that come first when looking for more photos to curate: the bank already has plenty of animals.
REVIEW_ORDER = ["food", "objects", "vehicles", "places", "plants", "animals"]


def review_more(meta: list[dict], limit: int, progress: Callable[[str], None] = print,
                note: Callable[[dict], str] = lambda m: "") -> int:
    """For /curate: Mistral Large 4 looks at photos nobody checked yet and gives the clear ones a short answer.
    No ranking test here: the player wins by naming the thing. Returns how many new photos it approved."""
    import mistral

    todo = [i for i, m in enumerate(meta) if not m.get("checked") and not (m.get("answer") or {}).get("en")]
    random.Random(11).shuffle(todo)
    rank = {g: k for k, g in enumerate(REVIEW_ORDER)}
    todo.sort(key=lambda i: rank.get(meta[i].get("group", ""), len(REVIEW_ORDER)))
    todo = todo[:limit]
    lock = threading.Lock()
    seen = {"checked": 0, "good": 0}

    def check(i: int) -> None:
        extra = note(meta[i])
        user = "Is this a good hidden photo?" + (f"\nWhat the photo's source says about it: {extra}" if extra else "")
        try:
            out, _ = mistral.chat_json(SYSTEM, user, image=IMAGES / f"{meta[i]['id']}.jpg")
        except Exception as error:  # noqa: BLE001
            print(f"[review] Mistral Large 4 failed on one photo: {str(error)[:120]}")
            return
        answer = {lang: str(out.get(lang, "")).strip().strip(".").lower() for lang in LANGS}
        ok = bool(out.get("good")) and all(answer.values()) and all(len(a.split()) <= 4 for a in answer.values())
        with lock:
            meta[i]["checked"] = True
            seen["checked"] += 1
            if ok:
                seen["good"] += 1
                meta[i]["answer"] = answer
                meta[i]["category"] = {lang: str(out.get(f"category_{lang}", "")).strip() for lang in LANGS}
            if seen["checked"] % 25 == 0:
                progress(f"[review] {seen['checked']}/{len(todo)} photos checked, {seen['good']} new ones for /curate")

    with ThreadPoolExecutor(6) as pool:
        list(pool.map(check, todo))
    progress(f"[review] done: {seen['checked']} photos checked, {seen['good']} new ones for /curate")
    return seen["good"]

