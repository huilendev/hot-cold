---
title: Hot Cold
emoji: 🔥
colorFrom: blue
colorTo: red
sdk: docker
app_port: 7860
pinned: false
short_description: Find the hidden photo by describing it
---

# Hot / Cold — backend

Serves `../docs/API.md`. Clipstral runs on this Mac (Apple GPU); Mistral Large 4 and Voxtral 3 go through the Mistral API.

## Run it

```bash
cd ~/Desktop/hot-cold/backend
cp .env.example .env            # then paste your MISTRAL_API_KEY into .env

# 1. Image bank (once). Needs data/photos.tsv from Unsplash Lite.
uv run scripts/build_bank.py --limit 50    # quick test
uv run scripts/build_bank.py               # BANK_SIZE photos (1000 by default)

# 2. Server
uv run server.py                # http://localhost:8000
```

Then, in another tab: `cd ~/Desktop/hot-cold/web && npm run dev` and open http://localhost:3000.

## What runs where

| Moment | Model | Where |
| --- | --- | --- |
| Building the bank | Clipstral, image side | This Mac, once |
| Every guess | Clipstral, text side, then a search over the bank | This Mac |
| Le Chonk's lines (intro, every guess, hint, end) | Mistral Large 4 | Mistral API |
| Hint and end of round | Mistral Large 4 looking at the hidden photo | Mistral API |
| Your voice → text | Voxtral (`voxtral-mini-transcribe-3`) | Mistral API |
| Le Chonk's voice | Voxtral TTS 3 (`voxtral-mini-tts-3-0`) | Mistral API |

Without `MISTRAL_API_KEY` the game still works: Le Chonk uses prewritten lines and there's no voice.

## Useful checks

- `curl localhost:8000/api/health` shows the bank size, the device Clipstral is on, and whether the API key is set.
- The terminal prints the hidden photo of every round (for testing).
- If Le Chonk's voice fails, try `TTS_FORMAT=wav` in `.env`. Voices: `CHONK_VOICE_EN`, `CHONK_VOICE_ES` (Voxtral 3 voice ids).

## Files

- `server.py`: routes, rounds, scoring, Le Chonk prompts.
- `mistral.py`: the three Mistral API calls (chat, transcription, speech).
- `clipstral_loader.py`: loads Clipstral from the weights in `../../le-chonk-hunt/clipstral`.
- `scripts/build_bank.py`: downloads, embeds and saves the bank.
- `prompts/chonk.txt`: Le Chonk's personality.
- `config.py`: every tunable (labels, guesses, voices, bank size).
