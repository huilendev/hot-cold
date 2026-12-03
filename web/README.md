# Hot / Cold — web

The game's UI. It talks to the backend through the contract in `../docs/API.md`.

```bash
npm install
npm run dev        # http://localhost:3000
```

- Without `NEXT_PUBLIC_API_URL` the game runs in **test mode**: simulated answers, a drawn sunset as the hidden photo, no voice. Words like "sunset", "sea" or "atardecer", "mar" warm it up.
- To use the real backend: copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_API_URL=http://localhost:8000`.
- Le Chonk's portrait: put the official asset at `public/lechonk.png`. Without it, an orange block stands in.

## Deploy a preview on Vercel

Import the repo in Vercel, set **Root Directory** to `web`, and add `NEXT_PUBLIC_API_URL` pointing at the backend Space.

## Files

- `app/Game.tsx`: the whole game screen (start, play, reveal).
- `app/HowItWorks.tsx`: the side panel that logs what each model did.
- `lib/heat.ts`: the background-as-thermometer colors.
- `lib/api.ts` / `lib/mock.ts`: real backend calls and test mode.
- `lib/i18n.ts`: English and Spanish copy.
