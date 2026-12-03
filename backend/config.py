"""All tunables in one place. Values come from environment variables (Space secrets) or backend/.env."""
from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

HERE = Path(__file__).parent
load_dotenv(HERE / ".env")

# ---------- Mistral API ----------
MISTRAL_API_KEY = os.environ.get("MISTRAL_API_KEY", "")
MISTRAL_BASE = "https://api.mistral.ai/v1"
CHAT_MODEL = os.environ.get("MISTRAL_CHAT_MODEL", "mistral-large-4")
STT_MODEL = os.environ.get("MISTRAL_STT_MODEL", "voxtral-mini-transcribe-3")
TTS_MODEL = os.environ.get("MISTRAL_TTS_MODEL", "voxtral-mini-tts-3-0")
VOICES = {"en": os.environ.get("CHONK_VOICE_EN", "voice_485"), "es": os.environ.get("CHONK_VOICE_ES", "voice_483")}
TTS_FORMAT = os.environ.get("TTS_FORMAT", "mp3")

# ---------- Clipstral ----------
# A local folder with the weights (on a Mac), or the Hugging Face repo (on the Space).
CLIPSTRAL_PATH = os.environ.get("CLIPSTRAL_PATH", "")
CLIPSTRAL_REPO = "mistralai/Mistral-Multimodal-Embed"

# ---------- Image bank ----------
# The bank is built once from Open Images (CC BY 2.0 photos) and saved in a Hugging Face dataset,
# so a restarted Space downloads it in a minute instead of rebuilding it.
HF_TOKEN = os.environ.get("HF_TOKEN", "")
BANK_REPO = os.environ.get("BANK_REPO", "")  # e.g. "huilen/hot-cold-bank"; empty = <your user>/hot-cold-bank
BANK = Path(os.environ.get("BANK_DIR", HERE / "bank"))
IMAGES = BANK / "images"  # <id>.jpg at 640 px wide, plus <id>_t.jpg at 240 px
BANK_SIZE = int(os.environ.get("BANK_SIZE", "2400"))
CAP_PER_CLASS = int(os.environ.get("CAP_PER_CLASS", "25"))  # at most this many photos of the same thing
TARGETS_WANTED = int(os.environ.get("TARGETS_WANTED", "300"))
EMBED_SIZE = 336  # Clipstral is stable from 224 to 1036 px; 336 keeps the CPU build reasonable

# ---------- Game ----------
MAX_GUESSES = 8
MAX_HINTS = 3
WIN_RANK = 3  # the hidden photo only has to land in the top 3
ROUND_TTL_S = 2 * 60 * 60
# Labels by heat, so they mean the same whatever the bank size (docs/API.md).
LABELS = [(0.75, "burning"), (0.5, "hot"), (0.25, "warm"), (0.1, "cold")]
MOSAIC_COLS = {"start": 8, "freezing": 8, "cold": 12, "warm": 18, "hot": 28, "burning": 44, "found": 44}

ALLOWED_ORIGINS = [o for o in os.environ.get("ALLOWED_ORIGINS", "").split(",") if o] + ["http://localhost:3000"]
PORT = int(os.environ.get("PORT", "7860" if os.environ.get("SPACE_ID") else "8000"))
