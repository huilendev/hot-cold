# Hot / Cold: plan de construcción

Actualizado: 3 de diciembre de 2026. Objetivo: demo jugable para la weekly del martes 8.

## Versión de prueba (3 de diciembre)

Para probar el juego completo ya, Claude escribió un backend de prueba en `backend/` con los tres modelos conectados (Clipstral en tu Mac, Mistral Large 4 y Voxtral por API). Cómo correrlo: `backend/README.md`. Los pasos de Vibe de abajo quedan para la versión final, una vez que el juego esté pulido.

## Cómo se reparte

| Parte | Quién | Dónde corre |
| --- | --- | --- |
| UI y visual (`web/`) | Claude | Vercel (previews) |
| Backend (`backend/`): Clipstral, ranking, Le Chonk, voz | Mistral Vibe, con los prompts de abajo | Tu Mac ahora; Space de Hugging Face en CPU después |
| Contrato entre las dos partes | `docs/API.md` | — |
| Cómo se construye el backend | `docs/BACKEND.md` | — |

Las imágenes se procesan una sola vez en tu Mac. En vivo, Clipstral solo procesa la frase del jugador con la parte de texto del modelo, en CPU: no hace falta GPU.

## Importante: el banco de imágenes

La licencia de Unsplash Lite permite usarlo internamente, pero prohíbe publicar o mostrar las fotos fuera de la empresa sin permiso escrito de Unsplash. Sirve para desarrollar en tu Mac. Antes de mostrar el link de Vercel a Mistral o de publicar la Space, hay que cambiar el banco (o conseguir el permiso). El backend lee un manifiesto genérico, así que cambiarlo es correr `build_bank.py` con otra fuente.

## Paso 0: preparar (vos, en Ghostty)

```bash
mkdir -p ~/Desktop/hot-cold/backend/data && cd ~/Desktop/hot-cold
git init
printf ".env\n.venv/\nnode_modules/\n.next/\nbackend/data/\nbackend/bank/images/\n" > .gitignore
```

1. Conectá `~/Desktop/hot-cold` al chat (o avisame y te pido acceso), así copio `docs/`.
2. Bajá Unsplash Lite desde https://unsplash.com/data/lite/latest, descomprimilo y dejá `photos.tsv` en `backend/data/` (el resto de los archivos no hace falta).
3. Creá `backend/.env` con tu `MISTRAL_API_KEY`.

## Paso 1: banco de imágenes (Vibe, en Plan Mode con Shift+Tab)

```text
Read docs/API.md and docs/BACKEND.md first; they are the spec.
Set up backend/ as a uv project (Python 3.11) with FastAPI, uvicorn, numpy, pillow, httpx, python-dotenv and the mistralai SDK.
Then build only the image bank:
1. scripts/unsplash_to_manifest.py: read data/photos.tsv and write data/manifest.csv with the generic columns from BACKEND.md. Skip aspect ratios outside 0.5–2.0 and sample 5,000 photos evenly.
2. scripts/build_bank.py: download each image at 448 px wide into bank/images/, embed it with Clipstral's image tower on mps (fall back to cpu) in batches, L2-normalise, and write bank/vectors.f16.npy and bank/meta.json in the same order. Make it resumable and show progress with rich.
Reuse the Clipstral weights and loading code from ../../le-chonk-hunt (it already works on this Mac). Do not download the weights again.
Test with --limit 50 before anything else and print the time per image.
```

Cuando ande con 50, corrés el banco completo (con 5.000 imágenes puede tardar un rato largo; dejalo corriendo).

## Paso 2: el juego sin Le Chonk (Vibe)

```text
Implement clipstral_text.py, game.py, config.py and app.py following docs/API.md and docs/BACKEND.md, for these routes only: GET /api/health, POST /api/round, POST /api/guess, GET /api/reveal.
- Load only Clipstral's text tower, float32 on CPU, once at startup. Print how long one phrase takes to embed.
- For now /api/round picks a random target from bank/meta.json and returns a fixed intro line. Until bank/targets.json exists, compute the mosaic on the fly from bank/images with Pillow.
- Every response carries events exactly as the contract says.
- CORS for http://localhost:3000 and https://*.vercel.app.
Then start the server on port 8000 and show me curl calls that play a full round: start, three guesses, reveal.
```

## Paso 3: Le Chonk y la voz (Vibe)

```text
Implement chonk.py, voice.py and prompts/chonk.txt following docs/BACKEND.md, and add POST /api/chonk, POST /api/voice and POST /api/transcribe from docs/API.md.
Use mistral-large-4 for Le Chonk (with the target image only for moment=hint and moment=end).
Look up in docs.mistral.ai the exact model ids for Voxtral TTS 3 and its preset voices, pick one voice for Le Chonk and put the ids in .env.example.
/api/round should now ask Le Chonk for the intro line.
Test each route with curl and save one example audio to /tmp/chonk.mp3.
```

## Paso 4: imágenes que se puedan encontrar (Vibe)

```text
Implement scripts/pick_targets.py following the "Targets" section of docs/BACKEND.md: Mistral Large 4 describes each candidate image in one sentence, Clipstral checks the candidate's rank for that sentence, and only ranks 1 to 3 are kept in bank/targets.json. Aim for 300 targets, print how many candidates were rejected, and make /api/round pick only from targets.json.
```

## Paso 5: Space de Hugging Face (Vibe, cuando haya banco publicable)

```text
Add a Dockerfile for a Hugging Face Space (Docker SDK, free CPU hardware) that serves the backend on port 7860. It downloads Clipstral from Hugging Face at build time, ships bank/vectors.f16.npy, meta.json and targets.json (not the images), and reads MISTRAL_API_KEY from the Space secrets. Add the README front matter the Space needs.
```

## Mientras tanto (Claude)

- `web/`: la UI en Next.js con un modo de prueba que responde como el backend, para avanzar sin esperar a Vibe.
- El panel "Cómo funciona" se arma con los `events` de cada respuesta.
- Cuando el backend ande en tu Mac, se conectan cambiando `NEXT_PUBLIC_API_URL`.
