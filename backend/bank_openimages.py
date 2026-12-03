"""Builds the image bank from Open Images (validation split), in the cloud.

Open Images photos are listed as CC BY 2.0, so they can be shown in a public demo with credit
to each author. The labels are human-verified, which lets us keep only concrete, easy-to-describe
things (animals, food, objects, vehicles, plants, buildings) and skip photos of people.

Steps: pick photos by label → download from the public CVDF mirror → resize → embed with Clipstral
→ pick the hidden photos a short description can find (Mistral Large 4 + Clipstral) → save to bank/.
"""
from __future__ import annotations

import csv
import io
import json
import random
import threading
import time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from typing import Callable

import httpx
import numpy as np
from PIL import Image, ImageOps

from config import BANK, BANK_SIZE, CAP_PER_CLASS, EMBED_SIZE, IMAGES, TARGETS_WANTED, WIN_RANK

OI = "https://storage.googleapis.com/openimages"
CLASSES_URL = f"{OI}/v7/oidv7-class-descriptions.csv"
LABELS_URL = f"{OI}/v7/oidv7-val-annotations-human-imagelabels.csv"
IMAGES_URL = f"{OI}/2018_04/validation/validation-images-with-rotation.csv"
PHOTO_URL = "https://open-images-dataset.s3.amazonaws.com/validation/{id}.jpg"

# Concrete things only. Share = part of the bank for each group.
GROUPS: dict[str, tuple[float, list[str]]] = {
    "animals": (0.36, [
        "Dog", "Cat", "Bird", "Horse", "Cattle", "Sheep", "Goat", "Pig", "Chicken", "Duck", "Goose", "Swan", "Owl",
        "Eagle", "Parrot", "Penguin", "Fish", "Shark", "Dolphin", "Whale", "Turtle", "Tortoise", "Frog", "Snake",
        "Lizard", "Butterfly", "Bee", "Spider", "Rabbit", "Squirrel", "Mouse", "Hamster", "Deer", "Elephant",
        "Giraffe", "Zebra", "Lion", "Tiger", "Leopard", "Bear", "Brown bear", "Polar bear", "Monkey", "Camel",
        "Kangaroo", "Fox", "Raccoon", "Jellyfish", "Starfish", "Crab", "Snail", "Ladybug", "Dragonfly", "Seal",
        "Otter", "Alpaca", "Bull", "Donkey", "Flamingo", "Peafowl", "Hedgehog", "Koala", "Panda", "Red panda",
    ]),
    "food": (0.2, [
        "Pizza", "Hamburger", "Sandwich", "Hot dog", "Cake", "Cookie", "Doughnut", "Bread", "Croissant",
        "Ice cream", "Pasta", "Salad", "Sushi", "Taco", "Burrito", "Pancake", "Waffle", "Muffin", "Cupcake",
        "Coffee", "Tea", "Wine", "Beer", "Cocktail", "Juice", "Apple", "Banana", "Orange", "Lemon", "Strawberry",
        "Grape", "Watermelon", "Pineapple", "Pear", "Peach", "Cherry", "Tomato", "Carrot", "Broccoli", "Potato",
        "Pumpkin", "Egg", "Cheese", "Chocolate", "Candy", "Popcorn", "French fries", "Soup", "Cucumber",
        "Mushroom", "Bell pepper", "Pretzel", "Dessert", "Fruit", "Vegetable",
    ]),
    "objects": (0.24, [
        "Chair", "Table", "Couch", "Bed", "Lamp", "Clock", "Watch", "Book", "Guitar", "Piano", "Violin", "Drum",
        "Camera", "Mobile phone", "Laptop", "Computer keyboard", "Television", "Headphones", "Umbrella", "Backpack",
        "Handbag", "Suitcase", "Hat", "Sunglasses", "Footwear", "Boot", "Teddy bear", "Toy", "Ball", "Football",
        "Basketball", "Tennis racket", "Kite", "Balloon", "Candle", "Vase", "Bottle", "Mug", "Coffee cup",
        "Teapot", "Bowl", "Plate", "Knife", "Scissors", "Pen", "Doll", "Bench", "Mirror", "Christmas tree",
        "Trumpet", "Saxophone", "Accordion", "Bicycle helmet", "Skateboard", "Surfboard", "Ski", "Snowboard",
        "Globe", "Typewriter", "Sewing machine", "Microphone", "Lantern", "Hammer", "Bell",
    ]),
    "vehicles": (0.1, [
        "Car", "Bus", "Truck", "Motorcycle", "Bicycle", "Train", "Airplane", "Boat", "Sailboat", "Ship",
        "Helicopter", "Tractor", "Taxi", "Ambulance", "Van", "Tram", "Canoe", "Hot air balloon", "Fire engine",
        "Golf cart", "Gondola",
    ]),
    "plants": (0.05, ["Flower", "Rose", "Sunflower", "Tulip", "Lily", "Cactus", "Houseplant", "Tree", "Palm tree"]),
    "places": (0.05, [
        "Lighthouse", "Castle", "Tower", "Bridge", "Windmill", "Church", "Skyscraper", "House", "Tent", "Fountain",
        "Statue", "Waterfall", "Volcano",
    ]),
}
# Photos with any of these are skipped: the game is about things, and it avoids showing people.
NO = {
    "Person", "Man", "Woman", "Boy", "Girl", "Human face", "Human body", "Human hair", "Human head", "Human arm",
    "Human hand", "Human leg", "Human eye", "Human nose", "Human mouth", "Human ear", "Human beard", "Child",
    "Baby", "Toddler", "Smile", "Selfie", "Crowd", "Team", "Bride", "Fashion", "Model", "Dancer", "Player",
    "Athlete", "Facial expression", "Portrait", "Text", "Font", "Logo", "Screenshot", "Poster", "Document",
}

Progress = Callable[[str, float], None]


def _csv(client: httpx.Client, url: str) -> list[dict]:
    r = client.get(url, timeout=300)
    r.raise_for_status()
    return list(csv.DictReader(io.StringIO(r.text)))


def pick(client: httpx.Client, progress: Progress) -> list[dict]:
    progress("Reading Open Images labels", 0.01)
    names = {}
    r = client.get(CLASSES_URL, timeout=120)
    r.raise_for_status()
    for row in csv.reader(io.StringIO(r.text)):
        if len(row) >= 2:
            names[row[0]] = row[1]
    wanted = {n.lower(): g for g, (_, ns) in GROUPS.items() for n in ns}
    order = {n.lower(): i for g, (_, ns) in GROUPS.items() for i, n in enumerate(ns)}
    no = {n.lower() for n in NO}

    labels: dict[str, set[str]] = defaultdict(set)
    for row in _csv(client, LABELS_URL):
        if row.get("Confidence") == "1":
            name = names.get(row["LabelName"], "").lower()
            if name:
                labels[row["ImageID"]].add(name)
    progress("Reading photo credits", 0.03)
    info = {row["ImageID"]: row for row in _csv(client, IMAGES_URL)}

    by_group: dict[str, list[tuple[str, str]]] = defaultdict(list)
    for image_id, ls in labels.items():
        if ls & no or image_id not in info:
            continue
        hits = [n for n in ls if n in wanted]
        if not hits:
            continue
        main = min(hits, key=lambda n: (n in ("fruit", "vegetable", "dessert", "toy", "tree", "flower"), order[n]))
        by_group[wanted[main]].append((image_id, main))

    rng = random.Random(7)
    chosen: list[dict] = []
    per_class: Counter = Counter()
    for group, (share, _) in GROUPS.items():
        pool = by_group[group]
        rng.shuffle(pool)
        quota = round(BANK_SIZE * share * 1.25)  # 25% extra: some downloads fail
        for image_id, main in pool:
            if len([c for c in chosen if c["group"] == group]) >= quota:
                break
            if per_class[main] >= CAP_PER_CLASS:
                continue
            per_class[main] += 1
            row = info[image_id]
            chosen.append({
                "id": image_id,
                "group": group,
                "main": main,
                "labels": sorted(labels[image_id] & set(wanted)),
                "rotation": row.get("Rotation") or "0",
                "credit": {
                    "name": row.get("Author") or "Open Images",
                    "url": row.get("OriginalLandingURL") or "https://storage.googleapis.com/openimages/web/index.html",
                    "license": row.get("License") or "https://creativecommons.org/licenses/by/2.0/",
                },
            })
    print(f"[bank] picked {len(chosen)} candidates: {dict(Counter(c['group'] for c in chosen))}")
    return chosen


def download(items: list[dict], progress: Progress) -> list[dict]:
    IMAGES.mkdir(parents=True, exist_ok=True)
    done = [0]
    lock = threading.Lock()

    def get(it: dict) -> dict | None:
        full, thumb = IMAGES / f"{it['id']}.jpg", IMAGES / f"{it['id']}_t.jpg"
        try:
            if not full.exists():
                with httpx.Client(timeout=60, follow_redirects=True) as c:
                    r = c.get(PHOTO_URL.format(id=it["id"]))
                    r.raise_for_status()
                img = ImageOps.exif_transpose(Image.open(io.BytesIO(r.content))).convert("RGB")
                rot = int(float(it.get("rotation") or 0))
                if rot:
                    img = img.rotate(-rot, expand=True)
                if not 0.5 <= img.width / img.height <= 2.0:
                    return None
                img.thumbnail((640, 640 * 2))
                img.save(full, quality=85)
                t = img.copy()
                t.thumbnail((240, 480))
                t.save(thumb, quality=80)
            with Image.open(full) as im:
                it["width"], it["height"] = im.size
            return it
        except Exception:  # noqa: BLE001
            return None
        finally:
            with lock:
                done[0] += 1
                if done[0] % 50 == 0:
                    progress(f"Downloading photos ({done[0]}/{len(items)})", 0.05 + 0.25 * done[0] / len(items))

    with ThreadPoolExecutor(16) as pool:
        ok = [it for it in pool.map(get, items) if it]
    # Trim each group back to its share of BANK_SIZE.
    out, counts = [], Counter()
    for it in ok:
        if counts[it["group"]] < round(BANK_SIZE * GROUPS[it["group"]][0]):
            counts[it["group"]] += 1
            out.append(it)
    return out


def embed(clip, items: list[dict], progress: Progress) -> np.ndarray:
    vecs = []
    t0 = time.perf_counter()
    for i in range(0, len(items), 8):
        batch = []
        for it in items[i : i + 8]:
            img = Image.open(IMAGES / f"{it['id']}.jpg").convert("RGB")
            img.thumbnail((EMBED_SIZE, EMBED_SIZE))
            batch.append(img)
        vecs.append(clip.embed_images(batch).numpy())
        n = min(i + 8, len(items))
        if (i // 8) % 10 == 0:
            eta = (time.perf_counter() - t0) / n * (len(items) - n)
            progress(f"Clipstral is reading the photos ({n}/{len(items)}, ~{eta / 60:.0f} min left)", 0.3 + 0.5 * n / len(items))
    return np.concatenate(vecs).astype(np.float32)


def pick_targets(clip, items: list[dict], vecs: np.ndarray, progress: Progress) -> list[int]:
    """Keeps photos that a short, plain description finds in the top WIN_RANK."""
    import mistral

    system = ("You help build a guessing game. Describe the photo the way a player would guess it: 2 to 5 words, "
              "English, the main thing plus at most one detail (a color or what it's doing). "
              'Examples: "orange cat", "red double-decker bus", "pizza with mushrooms". Return only JSON: {"caption": "..."}')
    order = list(range(len(items)))
    random.Random(3).shuffle(order)
    keep: list[int] = []
    lock = threading.Lock()
    checked = [0]

    def check(i: int) -> None:
        if len(keep) >= TARGETS_WANTED:
            return
        try:
            out, _ = mistral.chat_json(system, f"Labels: {', '.join(items[i]['labels'])}", image=IMAGES / f"{items[i]['id']}.jpg")
            caption = str(out.get("caption", "")).strip()
        except Exception as error:  # noqa: BLE001
            print(f"[targets] caption failed: {error}")
            return
        if not caption:
            return
        with lock:
            q = clip.embed_texts([caption])[0].numpy()
            sims = vecs @ q
            rank = int((sims > sims[i]).sum()) + 1
            checked[0] += 1
            if rank <= WIN_RANK:
                items[i]["caption"] = caption
                keep.append(i)
            if checked[0] % 20 == 0:
                progress(f"Choosing photos a short description can find ({len(keep)}/{TARGETS_WANTED})",
                         0.8 + 0.19 * min(1, len(keep) / TARGETS_WANTED))

    with ThreadPoolExecutor(6) as pool:
        list(pool.map(check, order[: TARGETS_WANTED * 4]))
    print(f"[targets] kept {len(keep)} of {checked[0]} checked")
    return keep


def build(clip, progress: Progress) -> None:
    with httpx.Client(follow_redirects=True) as client:
        items = download(pick(client, progress), progress)
    vecs = embed(clip, items, progress)
    targets = pick_targets(clip, items, vecs, progress)
    BANK.mkdir(parents=True, exist_ok=True)
    for it in items:
        it.pop("rotation", None)
    np.save(BANK / "vectors.f16.npy", vecs.astype(np.float16))
    (BANK / "meta.json").write_text(json.dumps(items, ensure_ascii=False))
    (BANK / "targets.json").write_text(json.dumps([items[i]["id"] for i in targets]))
    progress("Bank ready", 1.0)
    print(f"[bank] ready: {len(items)} photos, {len(targets)} hidden-photo candidates")
