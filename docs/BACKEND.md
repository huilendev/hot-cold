> Voice (Voxtral) was removed from the game in Dec 2026; the Voxtral notes below are kept only as history.

# Hot / Cold — backend spec

The backend is built with Mistral Vibe and uses only Mistral models. It serves the contract in `docs/API.md`. Read that file first; this one says how to build it.

## Stack

- Python 3.11, `uv`, FastAPI + uvicorn.
- Clipstral (`mistralai/Mistral-Multimodal-Embed`) for embeddings. Images are embedded **offline** on the Mac; at runtime only the **text tower** is loaded, on CPU.
- Mistral API (`mistralai` SDK) for Mistral Large 4 and Voxtral. Key from `MISTRAL_API_KEY`.
- Deploy target: a Hugging Face Space with the Docker SDK on free CPU hardware (2 vCPU, 16 GB RAM). Vercel only hosts the web UI.

## Layout

```
backend/
  app.py                 # FastAPI app: routes from docs/API.md
  clipstral_text.py      # loads only the text tower, embeds phrases
  game.py                # rounds, scoring, labels, share string
  chonk.py               # Le Chonk lines (Mistral Large 4)
  voice.py               # Voxtral TTS + transcription
  config.py              # all tunables and env vars
  prompts/chonk.txt      # Le Chonk system prompt
  bank/
    meta.json            # [{id, url, thumb, width, height, blur_hash, credit}]
    vectors.f16.npy      # float16, shape (N, 1024), L2-normalised, same order as meta.json
    targets.json         # ids that are allowed to be the hidden image
  scripts/
    build_bank.py        # runs on the Mac: downloads images, embeds them, writes bank/
    pick_targets.py      # runs on the Mac: keeps targets that a fair description can find
  Dockerfile
  pyproject.toml
```

## Clipstral

- Weights are already on this Mac at `../../le-chonk-hunt/clipstral` (do not download them again). `../../le-chonk-hunt` has working code that loads Clipstral on the Apple GPU (`mps`); follow it.
- Text and image vectors must be L2-normalised. Similarity = dot product.
- `build_bank.py` uses the image tower on `mps` (fall back to `cpu`), in batches, at 448 px. It must be resumable (skip ids already embedded) because a full run takes a long time.
- At runtime, `clipstral_text.py` loads only what the text tower needs, in float32 on CPU, once at startup. Embed a phrase as-is (no "a photo of" template): the player's own words are the point.

## Image bank

- Source for development: the Unsplash Lite dataset (`photos.tsv`, columns `photo_id`, `photo_image_url`, `photo_url`, `photo_width`, `photo_height`, `blur_hash`, `photographer_first_name`, `photographer_last_name`). Its license allows internal use only: **do not publish a Space with it**. The bank must be swappable, so `build_bank.py` reads a generic manifest (`id, image_url, page_url, credit_name, width, height, blur_hash`) and a small adapter turns `photos.tsv` into that manifest.
- Start with 5,000 images: skip photos with an aspect ratio outside 0.5–2.0, and sample evenly.
- Display URLs: Unsplash image URLs accept size parameters; use `?w=640&q=80&auto=format` for `url` and `?w=200&q=70&auto=format` for `thumb`.

## Targets

`pick_targets.py` makes sure every hidden image is findable:

1. Sample candidates from the bank.
2. Ask Mistral Large 4 (with the image) for one plain sentence describing it, the way a player would.
3. Embed that sentence and check the candidate's rank. Keep it only if the rank is 1 to 3.
4. Write the kept ids to `bank/targets.json` (aim for 300).
5. For each kept target, precompute its mosaics (average color per cell) at 8, 12, 18, 28 and 44 columns, with rows from the aspect ratio as in `docs/API.md`, and store them in `targets.json` next to the id. The Space doesn't ship the images, so the mosaics must be precomputed.

## Game

- Rounds live in memory (dict with a 2-hour TTL). One Space instance is enough for a demo.
- `rank = 1 + count(similarity > similarity_of_target)`.
- Heat, labels, max guesses (5), hint allowance (1) and share squares exactly as in `docs/API.md`; thresholds in `config.py`.
- Hints: top 5 by similarity, excluding the target.
- Mosaic: `/api/round` returns the 8-column mosaic; `/api/guess` returns the mosaic for the best label so far (table in `docs/API.md`). Never send the target's id or URL before the round is over.
- `/api/guess` never calls the Mistral API.

## Le Chonk (Mistral Large 4)

- Model id from `MISTRAL_CHAT_MODEL`, default `mistral-large-4`.
- System prompt in `prompts/chonk.txt`: Le Chonk is Mistral's chonky orange cat hosting the game; playful, a little smug, warm; never mean; one line, max 14 words, in the round's language; no emojis. Output JSON `{"line": "..."}`.
- `moment="guess"`: gets the list of guesses with ranks and labels; reacts to the latest one, nudges without giving the answer away.
- `moment="hint"`: gets the target image and gives a vague clue (a color, a setting, a mood), never the main subject.
- `moment="end"`: gets the target image and the guesses; comments on how close the player got.
- Timeout 8 s; on failure return a line from a small fallback list per language and per label.

## Voxtral

- Text to speech: Voxtral TTS 3, one preset voice for Le Chonk, model id and voice from `MISTRAL_TTS_MODEL` and `CHONK_VOICE`. Check the exact ids in docs.mistral.ai (audio section).
- Transcription: `voxtral-mini-transcribe-3`, model id from `MISTRAL_STT_MODEL`, with the round language as a hint.

## Events

Every route returns `events` (see `docs/API.md`) with a plain-English `detail` and the measured `ms`. They feed the "How it works" panel, so write them for a curious player, not for a developer.

## Environment

```
MISTRAL_API_KEY=
MISTRAL_CHAT_MODEL=mistral-large-4
MISTRAL_TTS_MODEL=
CHONK_VOICE=
MISTRAL_STT_MODEL=voxtral-mini-transcribe-3
CLIPSTRAL_PATH=../../le-chonk-hunt/clipstral
ALLOWED_ORIGINS=
```

Never commit `.env`. On the Space, `MISTRAL_API_KEY` is a secret.
