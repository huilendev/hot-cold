"""Loads Clipstral (Mistral Multimodal Embed) from the weights already on this Mac.

Same approach as ~/Desktop/le-chonk-hunt (which works on this machine): transformers with
trust_remote_code, float32 on CPU / Apple GPU (mps), bfloat16 on NVIDIA. Tries mps, then cpu.
"""
from __future__ import annotations

import os
import time

import torch
from PIL import Image

os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")

from transformers import AutoImageProcessor, AutoModel, AutoTokenizer  # noqa: E402

from config import CLIPSTRAL_PATH, CLIPSTRAL_REPO  # noqa: E402
from pathlib import Path  # noqa: E402


class Clipstral:
    def __init__(self, device: str = "auto"):
        self.path = self._weights()
        self.tokenizer = AutoTokenizer.from_pretrained(self.path, trust_remote_code=True)
        self.processor = AutoImageProcessor.from_pretrained(self.path, trust_remote_code=True)
        for candidate in self._devices(device):
            try:
                self._load(candidate)
                self.embed_texts(["warm up"])
                break
            except Exception as error:  # noqa: BLE001
                print(f"[clipstral] {candidate} failed ({type(error).__name__}: {error}); trying the next one")
        else:
            raise SystemExit("Could not load Clipstral on any device.")
        print(f"[clipstral] ready on {self.device} ({self.dtype})")

    @staticmethod
    def _weights() -> Path:
        """A local folder if CLIPSTRAL_PATH points to one (Mac), otherwise download from Hugging Face (Space)."""
        if CLIPSTRAL_PATH:
            local = (Path(__file__).parent / CLIPSTRAL_PATH).resolve()
            if (local / "model.safetensors").exists() and (local / "model.safetensors").stat().st_size > 1_000_000:
                return local
        from huggingface_hub import snapshot_download

        t0 = time.perf_counter()
        path = Path(snapshot_download(CLIPSTRAL_REPO))
        print(f"[clipstral] weights from {CLIPSTRAL_REPO} in {time.perf_counter() - t0:.0f} s")
        return path

    @staticmethod
    def _devices(device: str) -> list[str]:
        if device != "auto":
            return [device]
        out = []
        if torch.cuda.is_available():
            out.append("cuda")
        if torch.backends.mps.is_available():
            out.append("mps")
        out.append("cpu")
        return out

    def _load(self, device: str) -> None:
        self.device = device
        self.dtype = torch.bfloat16 if device == "cuda" else torch.float32
        t0 = time.perf_counter()
        self.model = AutoModel.from_pretrained(self.path, trust_remote_code=True, dtype=self.dtype).eval().to(device)
        print(f"[clipstral] loaded on {device} in {time.perf_counter() - t0:.1f} s")

    @torch.inference_mode()
    def embed_texts(self, texts: list[str]) -> torch.Tensor:
        tok = self.tokenizer(texts, padding=True, return_tensors="pt")
        out = self.model.get_text_features(tok.input_ids.to(self.device), tok.attention_mask.to(self.device)).float().cpu()
        return torch.nn.functional.normalize(out, dim=-1)

    @torch.inference_mode()
    def embed_images(self, images: list[Image.Image]) -> torch.Tensor:
        pixel_values = [p.to(device=self.device, dtype=self.dtype) for p in self.processor(images)["pixel_values"]]
        out = self.model.get_image_features(pixel_values).float().cpu()
        return torch.nn.functional.normalize(out, dim=-1)
