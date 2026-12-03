"""Calls to the Mistral API: Mistral Large 4 (Le Chonk) and Voxtral 3 (listening).

Plain HTTP with httpx so every request is visible here. Docs:
- chat:        POST /v1/chat/completions
- transcribe:  POST /v1/audio/transcriptions   (form: model, file)
- speech:      POST /v1/audio/speech            (json: model, input, voice_id, response_format) → {"audio_data": base64}
"""
from __future__ import annotations

import base64
import json
import re
import time
from pathlib import Path

import httpx

from config import CHAT_MODEL, MISTRAL_API_KEY, MISTRAL_BASE, STT_MODEL, TTS_FORMAT, TTS_MODEL, VOICES

client = httpx.Client(base_url=MISTRAL_BASE, headers={"Authorization": f"Bearer {MISTRAL_API_KEY}"}, timeout=20)
chat_model = CHAT_MODEL


def _ms(t0: float) -> int:
    return round((time.perf_counter() - t0) * 1000)


def _explain(error: Exception) -> str:
    if isinstance(error, httpx.HTTPStatusError):
        return f"HTTP {error.response.status_code}: {error.response.text[:300]}"
    return f"{type(error).__name__}: {error}"


def pick_chat_model() -> str:
    """Checks that CHAT_MODEL exists for this API key; if not, picks the closest Large model."""
    global chat_model
    try:
        ids = [m["id"] for m in client.get("/models", timeout=10).json().get("data", [])]
    except Exception as error:  # noqa: BLE001
        print(f"[mistral] couldn't list models ({_explain(error)}); using {chat_model}")
        return chat_model
    if chat_model in ids:
        print(f"[mistral] Le Chonk uses {chat_model}")
        return chat_model
    large = [i for i in ids if "large" in i]
    preferred = [i for i in large if "large-4" in i or "large-26" in i] or [i for i in large if "latest" in i] or large
    if preferred:
        print(f"[mistral] {chat_model} isn't available for this key. Using {preferred[0]} (Large models found: {', '.join(large)})")
        chat_model = preferred[0]
    else:
        print(f"[mistral] no Large model found for this key; models: {', '.join(ids[:20])}")
    return chat_model


def image_data_url(path: Path) -> str:
    return "data:image/jpeg;base64," + base64.b64encode(path.read_bytes()).decode()


def _parse_line(text: str) -> dict:
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        m = re.search(r"\{.*\}", text, re.S)
        if m:
            try:
                return json.loads(m.group(0))
            except json.JSONDecodeError:
                pass
        return {"line": text.strip().strip('"')}


def chat_json(system: str, user: str, image: Path | None = None, timeout: float = 15) -> tuple[dict, int]:
    """Mistral Large 4 with JSON output. With an image, the model also sees the photo."""
    content: list[dict] | str = user
    if image:
        content = [{"type": "text", "text": user}, {"type": "image_url", "image_url": image_data_url(image)}]
    body = {
        "model": chat_model,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": content}],
        "response_format": {"type": "json_object"},
        "temperature": 0.8,
        "max_tokens": 1200,  # room for the model's reasoning before the line
    }
    t0 = time.perf_counter()
    try:
        r = client.post("/chat/completions", json=body, timeout=timeout)
        if r.status_code in (400, 422):  # some models reject JSON mode: retry without it
            print(f"[mistral] JSON mode rejected ({r.text[:200]}); retrying without it")
            body.pop("response_format")
            r = client.post("/chat/completions", json=body, timeout=timeout)
        r.raise_for_status()
    except Exception as error:
        raise RuntimeError(_explain(error)) from error
    text = r.json()["choices"][0]["message"]["content"]
    if isinstance(text, list):  # reasoning models answer in chunks: skip the "thinking" ones, keep the text
        text = "".join(c.get("text", "") for c in text if isinstance(c, dict) and c.get("type", "text") == "text")
    return _parse_line(text), _ms(t0)


def transcribe(audio: bytes, filename: str) -> tuple[str, int]:
    t0 = time.perf_counter()
    r = client.post("/audio/transcriptions", data={"model": STT_MODEL}, files={"file": (filename, audio)}, timeout=20)
    if r.status_code >= 400:
        raise RuntimeError(f"HTTP {r.status_code}: {r.text[:300]}")
    return r.json().get("text", "").strip(), _ms(t0)


def speak(text: str, lang: str) -> tuple[bytes, str, int]:
    """Not used by the game right now (Le Chonk doesn't talk). Kept for later."""
    t0 = time.perf_counter()
    r = client.post(
        "/audio/speech",
        json={"model": TTS_MODEL, "input": text, "voice_id": VOICES.get(lang, VOICES["en"]), "response_format": TTS_FORMAT},
        timeout=20,
    )
    r.raise_for_status()
    audio = base64.b64decode(r.json()["audio_data"])
    mime = {"mp3": "audio/mpeg", "wav": "audio/wav", "opus": "audio/ogg", "flac": "audio/flac"}.get(TTS_FORMAT, "audio/mpeg")
    return audio, mime, _ms(t0)
