"""Calls to the Mistral API: Mistral Large 4 (Le Chonk, hints, picking and judging answers).

Plain HTTP with httpx so every request is visible here. Docs:
- chat:        POST /v1/chat/completions
"""
from __future__ import annotations

import base64
import json
import re
import time
from pathlib import Path

import httpx

from config import CHAT_MODEL, MISTRAL_API_KEY, MISTRAL_BASE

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


def image_data_url(path: Path, max_side: int = 384) -> str:
    """Small JPEG as a data URL: enough for Le Chonk to see the photo, and much faster to answer."""
    from io import BytesIO

    from PIL import Image

    img = Image.open(path).convert("RGB")
    img.thumbnail((max_side, max_side))
    buf = BytesIO()
    img.save(buf, "JPEG", quality=80)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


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


def chat_json(system: str, user: str, image: Path | None = None, timeout: float = 45) -> tuple[dict, int]:
    out, ms, _ = chat_json_full(system, user, image, timeout)
    return out, ms


def chat_json_full(system: str, user: str, image: Path | None = None, timeout: float = 45) -> tuple[dict, int, str]:
    """Mistral Large 4 with JSON output → (answer, ms, what the model thought before answering).
    With an image, the model also sees the photo."""
    content: list[dict] | str = user
    if image:
        content = [{"type": "text", "text": user}, {"type": "image_url", "image_url": image_data_url(image)}]
    body = {
        "model": chat_model,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": content}],
        "response_format": {"type": "json_object"},
        "temperature": 0.8,
        "max_tokens": 3000,  # room for the model's reasoning before the line
        "reasoning_effort": "low",  # short lines don't need long thinking; dropped if the API rejects it
    }
    t0 = time.perf_counter()
    try:
        r = client.post("/chat/completions", json=body, timeout=timeout)
        if r.status_code in (400, 422):  # an option the model doesn't support: retry without the extras
            print(f"[mistral] request rejected ({r.text[:200]}); retrying without JSON mode and reasoning_effort")
            body.pop("response_format", None)
            body.pop("reasoning_effort", None)
            r = client.post("/chat/completions", json=body, timeout=timeout)
        r.raise_for_status()
    except Exception as error:
        raise RuntimeError(_explain(error)) from error
    text, thinking = _split(r.json())
    if not text.strip():  # all the tokens went to thinking: ask once more, with more room and default reasoning
        print(f"[mistral] empty answer (finish_reason={r.json()['choices'][0].get('finish_reason')}); retrying once")
        body.pop("reasoning_effort", None)
        body["max_tokens"] = 6000
        try:
            r = client.post("/chat/completions", json=body, timeout=timeout)
            r.raise_for_status()
        except Exception as error:
            raise RuntimeError(_explain(error)) from error
        text, thinking = _split(r.json())
    return _parse_line(text), _ms(t0), thinking.strip()


def _flatten(part) -> str:
    if isinstance(part, str):
        return part
    if isinstance(part, list):
        return "".join(_flatten(p) for p in part)
    if isinstance(part, dict):
        return _flatten(part.get("text") or part.get("thinking") or "")
    return ""


def _split(data: dict) -> tuple[str, str]:
    """Reasoning models answer in chunks: "thinking" ones (shown in the How it works panel) and the text."""
    content = data["choices"][0]["message"]["content"] or ""
    if isinstance(content, str):
        return content, ""
    text = "".join(_flatten(c) for c in content if isinstance(c, dict) and c.get("type", "text") == "text")
    thinking = "".join(_flatten(c.get("thinking")) for c in content if isinstance(c, dict) and c.get("type") == "thinking")
    return text, thinking
