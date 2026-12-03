"""Keeps the image bank in a Hugging Face dataset so it's built only once.

A Space's disk is wiped when it restarts or wakes up from sleep. The first boot builds the bank
(about an hour on the free CPU) and uploads it; every later boot just downloads it.
"""
from __future__ import annotations

from config import BANK, BANK_REPO, HF_TOKEN

FILES = ("meta.json", "vectors.f16.npy", "targets.json")


def present() -> bool:
    return all((BANK / f).exists() for f in FILES)


def repo_id() -> str | None:
    if BANK_REPO:
        return BANK_REPO
    if not HF_TOKEN:
        return None
    from huggingface_hub import whoami

    return f"{whoami(token=HF_TOKEN)['name']}/hot-cold-bank"


def pull() -> bool:
    """Downloads the bank if it was already built. True when the bank is ready locally."""
    if present():
        return True
    repo = repo_id()
    if not repo:
        return False
    from huggingface_hub import snapshot_download

    try:
        snapshot_download(repo, repo_type="dataset", local_dir=BANK, token=HF_TOKEN or None)
    except Exception as error:  # noqa: BLE001  (not built yet, or no access)
        print(f"[bank] no saved bank in {repo} yet ({type(error).__name__})")
        return False
    return present()


def push() -> None:
    repo = repo_id()
    if not repo or not HF_TOKEN:
        print("[bank] HF_TOKEN not set: the bank stays on this disk only and will be rebuilt after a restart")
        return
    from huggingface_hub import HfApi

    api = HfApi(token=HF_TOKEN)
    api.create_repo(repo, repo_type="dataset", private=True, exist_ok=True)
    api.upload_folder(repo_id=repo, repo_type="dataset", folder_path=str(BANK), commit_message="Hot / Cold image bank")
    print(f"[bank] saved to https://huggingface.co/datasets/{repo}")
