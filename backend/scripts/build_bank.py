"""Builds the image bank on this Mac: picks photos from Unsplash Lite, downloads them,
embeds them with Clipstral and writes bank/vectors.f16.npy + bank/meta.json.

    uv run scripts/build_bank.py            # BANK_SIZE photos (default 1000)
    uv run scripts/build_bank.py --limit 50 # quick test

Resumable: downloaded images and computed vectors are kept, so a second run only does
what's missing. Unsplash Lite is for internal use only: don't publish a bank built from it.
"""
from __future__ import annotations

import argparse
import csv
import json
import random
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import httpx
import numpy as np
from PIL import Image
from rich.progress import Progress

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from config import BANK, BANK_SIZE, DATA, EMBED_WIDTH, IMAGES  # noqa: E402

csv.field_size_limit(10_000_000)


def pick(limit: int) -> list[dict]:
    tsv = DATA / "photos.tsv"
    if not tsv.exists():
        tsv = DATA / "photos.tsv000"  # some Unsplash releases use this name
    if not tsv.exists():
        raise SystemExit("Put Unsplash Lite's photos.tsv in backend/data/ (https://unsplash.com/data/lite/latest).")
    rows = []
    with tsv.open(newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f, delimiter="\t"):
            try:
                ratio = float(r["photo_aspect_ratio"])
            except (KeyError, ValueError):
                continue
            if 0.5 <= ratio <= 2.0 and r.get("photo_image_url"):
                rows.append(r)
    random.Random(7).shuffle(rows)  # fixed seed: same bank every run
    out = []
    for r in rows[:limit]:
        name = " ".join(x for x in (r.get("photographer_first_name"), r.get("photographer_last_name")) if x).strip()
        out.append(
            {
                "id": r["photo_id"],
                "base": r["photo_image_url"],
                "url": f"{r['photo_image_url']}?w=640&q=80&auto=format",
                "thumb": f"{r['photo_image_url']}?w=240&q=70&auto=format",
                "width": int(float(r.get("photo_width") or 3)),
                "height": int(float(r.get("photo_height") or 2)),
                "blur_hash": r.get("blur_hash") or None,
                "credit": {"name": name or r.get("photographer_username", "Unsplash"), "url": r.get("photo_url", "")},
                "description": r.get("ai_description") or r.get("photo_description") or "",
            }
        )
    return out


def download(items: list[dict]) -> list[dict]:
    IMAGES.mkdir(parents=True, exist_ok=True)
    todo = [it for it in items if not (IMAGES / f"{it['id']}.jpg").exists()]
    ok = {it["id"] for it in items} - {it["id"] for it in todo}
    if todo:
        with httpx.Client(timeout=30, follow_redirects=True) as client, Progress() as bar:
            task = bar.add_task("Downloading", total=len(todo))

            def get(it: dict) -> str | None:
                try:
                    r = client.get(f"{it['base']}?w={EMBED_WIDTH}&q=85&fm=jpg")
                    r.raise_for_status()
                    (IMAGES / f"{it['id']}.jpg").write_bytes(r.content)
                    return it["id"]
                except Exception:  # noqa: BLE001
                    return None
                finally:
                    bar.advance(task)

            with ThreadPoolExecutor(16) as pool:
                ok |= {i for i in pool.map(get, todo) if i}
    return [it for it in items if it["id"] in ok]


def embed(items: list[dict]) -> np.ndarray:
    from clipstral_loader import Clipstral

    partial = BANK / "partial.npz"
    done: dict[str, np.ndarray] = {}
    if partial.exists():
        z = np.load(partial)
        done = dict(zip(z["ids"].tolist(), z["vecs"]))
    todo = [it for it in items if it["id"] not in done]
    if todo:
        clip = Clipstral()
        t0 = time.perf_counter()
        with Progress() as bar:
            task = bar.add_task("Embedding with Clipstral", total=len(todo))
            for i in range(0, len(todo), 8):
                batch = todo[i : i + 8]
                imgs = [Image.open(IMAGES / f"{it['id']}.jpg").convert("RGB") for it in batch]
                vecs = clip.embed_images(imgs).numpy()
                for it, v in zip(batch, vecs):
                    done[it["id"]] = v
                bar.advance(task, len(batch))
                if (i // 8) % 25 == 0:
                    np.savez(partial, ids=np.array(list(done)), vecs=np.stack(list(done.values())))
        np.savez(partial, ids=np.array(list(done)), vecs=np.stack(list(done.values())))
        print(f"[bank] {len(todo)} images in {time.perf_counter() - t0:.0f} s "
              f"({(time.perf_counter() - t0) / len(todo) * 1000:.0f} ms per image)")
    return np.stack([done[it["id"]] for it in items]).astype(np.float16)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=BANK_SIZE)
    args = ap.parse_args()
    BANK.mkdir(exist_ok=True)
    items = download(pick(args.limit))
    vectors = embed(items)
    for it in items:
        it.pop("base", None)
    np.save(BANK / "vectors.f16.npy", vectors)
    (BANK / "meta.json").write_text(json.dumps(items, ensure_ascii=False))
    print(f"[bank] ready: {len(items)} photos → bank/vectors.f16.npy + bank/meta.json")


if __name__ == "__main__":
    main()
