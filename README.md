# Hot / Cold

A web game for Mistral's Hugging Face Spaces: one photo is hidden among thousands and you describe it until you find it.
Clipstral (Mistral Multimodal Embed) ranks every photo for each description, and Le Chonk (Mistral Large 4) gives the hints and decides if your answer names the photo.

- Live: https://hot-cold-mu.vercel.app
- Backend (Hugging Face Space): https://huggingface.co/spaces/HuilenVilches/hot-cold

## Repo

| Folder | What | Deployed to |
| --- | --- | --- |
| `web/` | The game UI (Next.js) | Vercel |
| `backend/` | API: Clipstral, ranking, Le Chonk (FastAPI) | Hugging Face Space (Docker) |
| `docs/API.md` | The contract between `web/` and `backend/`. Change it first. | — |
| `docs/DEPLOY.md` | How to publish, and what it costs | — |

## Working on the UI

You don't need to run the backend: point the web app at the live Space.

```bash
cd web
npm install
echo "NEXT_PUBLIC_API_URL=https://huilenvilches-hot-cold.hf.space" > .env.local
npm run dev    # http://localhost:3000
```

Without `NEXT_PUBLIC_API_URL` the game runs in test mode with simulated answers.

## Working on the backend

See `backend/README.md`. It needs a Mistral API key in `backend/.env` (never commit it).

## Choosing the photos

Open `/curate` on the web app (for example https://hot-cold-mu.vercel.app/curate). It shows every photo that can be hidden, with its answer. Tap the ones to keep, download `curated.json`, put it in `backend/` and upload the backend to the Space. With that file, only those photos can be the hidden one; they still hide among the whole bank, so Clipstral keeps plenty of look-alikes to show. Set `CURATED_WHOLE_BANK=1` (a Space variable) to drop every other photo too. Delete the file to go back to the full list of hidden photos.
