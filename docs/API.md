# Hot / Cold — API contract

The contract between the web UI (`web/`, built with Claude, deployed on Vercel for previews) and the backend (`backend/`, built with Mistral Vibe, deployed as a Hugging Face Space). Both sides follow this file. If something here has to change, change this file first.

- Base URL: `NEXT_PUBLIC_API_URL` in the web app (local: `http://localhost:8000`).
- All bodies are JSON unless noted. All responses include `events` for the "How it works" panel.
- The Mistral API key lives only in the backend. The web app never calls Mistral directly.
- CORS: the backend allows `http://localhost:3000` and any `https://*.vercel.app` origin, plus origins listed in `ALLOWED_ORIGINS`.

## Game rules (shared by both sides)

- One hidden target image in a bank of `total` images.
- The player has up to five guesses and one optional hint per new round. Each guess is a phrase in any language or a photo.
- A guess is scored by the **rank** of the target among all bank images for that phrase (1 = best).
- The player wins when a guess puts the target in the top `win_rank` (8). The round ends on a win or when guesses run out.
- Hidden photos are chosen so a simple answer finds them: Mistral Large 4 keeps photos with one clear everyday subject and writes a 1–3 word answer in English and French ("bouquet de fleurs"); Clipstral must rank the photo in the top 4 for that answer. `targets.json` is `{"version": 3, "en": [ids], "fr": [ids]}`; a language missing from an older bank uses the English list, and Le Chonk writes its French names when the round starts.
- You win by naming the thing, not by rank: the guess must contain one of the names Mistral Large 4 listed for the photo at round start, or, if the photo is in the top 40, Mistral Large 4 must judge it the same thing. Rank only sets the temperature.
- The mosaic sharpens with the best guess and with every guess: `cols = max(by_label, 10 + 6 × guesses)`, up to 64.
- Heat goes from 0 (freezing) to 1 (found): `heat = 1 - ln(rank) / ln(total)`, rounded to 3 decimals.
- Labels by heat, so they mean the same whatever the bank size (tunable in the backend config):

| Heat | `label` | With 5,000 photos |
| --- | --- | --- |
| top 8 | `found` | #1–8 |
| 0.75 or more | `burning` | #9 |
| 0.5 to 0.75 | `hot` | #9–70 |
| 0.25 to 0.5 | `warm` | #71–594 |
| 0.1 to 0.25 | `cold` | #595–2,140 |
| under 0.1 | `freezing` | #2,141–5,000 |

## Shared types

```ts
type Image = {
  id: string;          // bank id
  url: string;         // display URL (already sized for the UI, ~640px wide)
  thumb: string;       // small URL (~200px wide)
  width: number;
  height: number;
  blur_hash?: string;  // placeholder while loading
  credit?: { name: string; url: string }; // photographer / source page
};

type Event = {
  model: "clipstral" | "mistral-large-4" | "system";
  step: string;        // machine name, e.g. "embed_text", "search", "write_line", "judge", "pixelate"
  detail: string;      // one sentence for the How it works panel, in the round's language
  thinking?: string;   // Mistral Large 4's reasoning; the answer is blacked out (▇▇▇) until the round ends
  output?: string;     // what came out: Le Chonk's line, a decision, a transcript, a rank
  images?: Image[];    // Clipstral's closest photos
  ms: number;          // how long the step took
};

type Label = "found" | "burning" | "hot" | "warm" | "cold" | "freezing";

// The hidden photo, pixelated. Average color of each cell, row-major, as "#rrggbb".
// The UI draws it as the main visual; it gets sharper as the player gets closer.
type Mosaic = { cols: number; rows: number; colors: string[] };
```

## The mosaic

The hidden photo is always on screen as a mosaic. Its resolution follows the **best** rank so far (it never gets blurrier):

| Best label so far | `cols` |
| --- | --- |
| none yet (round start) | 8 |
| `freezing` | 8 |
| `cold` | 12 |
| `warm` | 18 |
| `hot` | 28 |
| `burning` | 44 |
| `found` | full photo, via `/api/reveal` |

`rows = max(1, round(cols × height / width))`. The backend never sends the target's URL or id before the round ends, so the mosaic is the only view of it.

## `GET /api/health`

Answers right away, even while the backend is still loading Clipstral or building the bank.
Game routes return `503` until `ready` is true; the UI shows `status` and `progress` meanwhile.

```json
{ "ok": true, "ready": true, "status": "Ready", "progress": 1.0, "total": 2400, "targets": {"en": 300, "fr": 300}, "win_rank": 8,
  "model": "mistral-multimodal-embed", "device": "cpu", "api_key": true }
```

## `GET /api/img/<id>.jpg` and `GET /api/img/<id>_t.jpg`

Photos of the bank (640 px and 240 px wide). `Image.url` and `Image.thumb` come as these relative
paths; the UI prefixes them with the backend URL.

## `POST /api/round`

Starts a round. The target is chosen by the backend and never sent before the round ends.

Request:
```json
{ "lang": "fr", "mode": "random" }
```
`lang`: `"en"` or `"fr"` (language of Le Chonk's lines and of the panel texts). `mode`: `"random"` for now; `"daily"` later.

Response:
```json
{
  "round_id": "r_8f3c…",
  "total": 5000,
  "max_guesses": 5,
  "max_hints": 1,
  "intro": "Escondí una foto entre 5.000. Describímela.",
  "mosaic": { "cols": 4, "rows": 3, "colors": ["#c4001d", "…"] },
  "events": [{ "model": "mistral-large-4", "step": "write_line", "detail": "Le Chonk wrote the intro line", "ms": 812 }]
}
```

## `POST /api/guess`

Scores one phrase. Must be fast (target: under 1.5 s on the Space CPU). Le Chonk's reaction is a separate call so this one never waits on Large 4.

Request:
```json
{ "round_id": "r_8f3c…", "text": "una playa al atardecer" }
```

Or, to guess with one of the hint photos ("looks like this one", a visual search with Clipstral):
```json
{ "round_id": "r_8f3c…", "image_id": "abc123" }
```
The query photo itself is left out of the ranking. Repeating the same text or photo returns `422`.

Response:
```json
{
  "guess_number": 3,
  "guesses_left": 2,
  "rank": 38,
  "best_rank": 38,
  "total": 5000,
  "heat": 0.573,
  "label": "hot",
  "won": false,
  "over": false,
  "hints": [Image, Image, Image, Image, Image],
  "mosaic": { "cols": 10, "rows": 7, "colors": ["#c4001d", "…"] },
  "events": [
    { "model": "clipstral", "step": "embed_text", "detail": "Clipstral turned your phrase into 1,024 numbers", "ms": 240 },
    { "model": "clipstral", "step": "search", "detail": "Compared it with 5,000 images; the hidden one landed at #38", "ms": 6 }
  ]
}
```

- `hints`: the top 5 images for the phrase, **never including the target** (otherwise the hint gives it away).
- Errors: `404` unknown or expired round, `409` round already over, `422` empty text or longer than 200 characters.

## `POST /api/chonk`

Le Chonk's line (Mistral Large 4). Called by the UI right after `/api/guess`, in parallel with showing the result.

Request:
```json
{ "round_id": "r_8f3c…", "moment": "guess" }
```
`moment`: `"guess"` (react to the last guess), `"hint"` (player asked for help), `"end"` (round over: Large 4 sees the target image and comments on the player's guesses).
Asking for a hint uses the round's hint allowance. A further hint request returns `409`.

Response:
```json
{
  "line": "¿Playa? Tibio. Pero el sol no está donde pensás.",
  "hints_left": 1,
  "events": [{ "model": "mistral-large-4", "step": "write_line", "detail": "Le Chonk read your guesses and wrote a line", "ms": 950 }]
}
```

The backend builds the prompt from the round state it already holds (guesses, ranks, labels, language), so the UI sends nothing else.

## `POST /api/give-up`

Ends the round early so the player can see the photo. Request: `{ "round_id": "r_8f3c…" }` · Response: `{ "ok": true }`.

## `GET /api/reveal?round_id=…`

Only after the round is over (`409` otherwise).

```json
{
  "target": Image,
  "guesses": [{ "text": "una playa", "rank": 1240, "label": "cold" }],
  "won": true,
  "answer": "ramo de flores",
  "share": "Hot / Cold · 4/5\n🟦🟨🟧🟥",
  "events": []
}
```

Share squares by label: `freezing`/`cold` = 🟦, `warm` = 🟨, `hot` = 🟧, `burning` = 🟥, `found` = 🟩.

