// Test mode: answers shaped exactly like docs/API.md, so the UI can be built
// before the backend exists. Nothing here is used once NEXT_PUBLIC_API_URL is set.
import type { Api, Image, Label, Lang, Mosaic } from "./types";
import { heatFromRank, labelFromRank, MOSAIC_COLS, SQUARE } from "./heat";

const TOTAL = 5000;
const MAX = 8;

// The hidden photo in test mode: a drawn sunset over the sea.
const TARGET_SVG = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 640 427'><defs><linearGradient id='s' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#C4001D'/><stop offset='.55' stop-color='#FF8204'/><stop offset='1' stop-color='#FFAF01'/></linearGradient></defs><rect width='640' height='260' fill='url(#s)'/><circle cx='320' cy='250' r='70' fill='#FDDD73'/><rect y='250' width='640' height='177' fill='#044298'/><rect x='250' y='262' width='140' height='6' fill='#FDDD73' opacity='.7'/><rect x='275' y='282' width='90' height='5' fill='#FDDD73' opacity='.5'/><rect x='295' y='300' width='50' height='4' fill='#FDDD73' opacity='.4'/></svg>`;
const TARGET: Image = {
  id: "mock-target",
  url: `data:image/svg+xml;utf8,${encodeURIComponent(TARGET_SVG)}`,
  thumb: `data:image/svg+xml;utf8,${encodeURIComponent(TARGET_SVG)}`,
  width: 640,
  height: 427,
  credit: { name: "Test mode", url: "#" },
};
const KEYWORDS = [
  "sunset", "sun", "sea", "ocean", "water", "orange", "evening", "horizon", "beach", "sky",
  "atardecer", "sol", "mar", "océano", "oceano", "agua", "naranja", "tarde", "horizonte", "playa", "cielo",
];

// Same scene as TARGET_SVG, sampled by hand so test mode can pixelate it.
type RGB = [number, number, number];
const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
const mix = (a: RGB, b: RGB, k: number): RGB => a.map((v, i) => v + (b[i] - v) * k) as RGB;
function sceneAt(x: number, y: number): RGB {
  const px = x * 640;
  const py = y * 427;
  if (py >= 250) {
    const streak =
      (py >= 262 && py < 268 && px >= 250 && px < 390) ||
      (py >= 282 && py < 287 && px >= 275 && px < 365) ||
      (py >= 300 && py < 304 && px >= 295 && px < 345);
    return streak ? mix(hex("#044298"), hex("#FDDD73"), 0.6) : hex("#044298");
  }
  if ((px - 320) ** 2 + (py - 250) ** 2 <= 70 ** 2) return hex("#FDDD73");
  const t = py / 260;
  return t < 0.55 ? mix(hex("#C4001D"), hex("#FF8204"), t / 0.55) : mix(hex("#FF8204"), hex("#FFAF01"), (t - 0.55) / 0.45);
}
function mosaicFor(cols: number): Mosaic {
  const rows = Math.max(1, Math.round((cols * 427) / 640));
  const colors: string[] = [];
  const S = 6; // samples per cell side
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let acc: RGB = [0, 0, 0];
      for (let i = 0; i < S; i++)
        for (let j = 0; j < S; j++) {
          const p = sceneAt((c + (i + 0.5) / S) / cols, (r + (j + 0.5) / S) / rows);
          acc = acc.map((v, k) => v + p[k]) as RGB;
        }
      colors.push("#" + acc.map((v) => Math.round(v / (S * S)).toString(16).padStart(2, "0")).join(""));
    }
  }
  return { cols, rows, colors };
}

type Round = { lang: Lang; guesses: { text: string; rank: number; label: Label }[]; over: boolean; won: boolean };
const rounds = new Map<string, Round>();

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
function hash(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h);
}

function rankFor(text: string): number {
  const words = text.toLowerCase().split(/[^\p{L}]+/u);
  const hits = new Set(words.filter((w) => KEYWORDS.includes(w))).size;
  const base = [2600, 340, 24, 3, 1][Math.min(hits, 4)];
  if (base === 1) return 1;
  const jitter = 0.6 + (hash(text) % 80) / 100; // 0.6–1.4
  return Math.max(2, Math.min(TOTAL, Math.round(base * jitter)));
}

function hints(text: string): Image[] {
  const h = hash(text);
  return Array.from({ length: 5 }, (_, i) => {
    const seed = `hc-${h % 997}-${i}`;
    return {
      id: seed,
      url: `https://picsum.photos/seed/${seed}/640/427`,
      thumb: `https://picsum.photos/seed/${seed}/240/160`,
      width: 640,
      height: 427,
    };
  });
}

const LINES: Record<Lang, Record<Label | "intro" | "hint" | "endWon" | "endLost", string[]>> = {
  en: {
    intro: ["I hid a photo among 5,000. Describe it to me."],
    freezing: ["Freezing. You're describing a different universe.", "Not even close. Try looking up."],
    cold: ["Cold. Think about the colors.", "Brr. Wrong place, wrong time of day."],
    warm: ["Warm. Something in there is right.", "Lukewarm. Keep that word, change the rest."],
    hot: ["Hot. Now be more specific.", "Getting warm. You're circling it."],
    burning: ["You're on fire. One more detail.", "So close I can smell it."],
    found: ["Found it. I'm almost impressed."],
    hint: ["Think about the end of the day."],
    endWon: ["The sun gave it away, didn't it? Well played."],
    endLost: ["It was a sunset over the sea. You'll get the next one."],
  },
  es: {
    intro: ["Escondí una foto entre 5.000. Describímela."],
    freezing: ["Helado. Estás describiendo otro universo.", "Ni cerca. Probá mirando para arriba."],
    cold: ["Frío. Pensá en los colores.", "Brr. Lugar equivocado, hora equivocada."],
    warm: ["Tibio. Algo de eso va.", "Tibio. Quedate con esa palabra y cambiá el resto."],
    hot: ["Caliente. Ahora, más detalle.", "Caliente. Estás dando vueltas alrededor."],
    burning: ["Te quemás. Un detalle más.", "Tan cerca que lo huelo."],
    found: ["La encontraste. Casi me impresionás."],
    hint: ["Pensá en el final del día."],
    endWon: ["El sol te la regaló, ¿no? Bien jugado."],
    endLost: ["Era un atardecer sobre el mar. La próxima la sacás."],
  },
};
const pick = (a: string[], seed: number) => a[seed % a.length];

export const mockApi: Api = {
  mock: true,
  async health() {
    return { ready: true, status: "Ready", progress: 1, total: TOTAL, win_rank: 1 };
  },
  async round(lang) {
    await wait(500);
    const id = `mock_${Date.now()}`;
    rounds.set(id, { lang, guesses: [], over: false, won: false });
    return {
      round_id: id,
      total: TOTAL,
      max_guesses: MAX,
      intro: LINES[lang].intro[0],
      mosaic: mosaicFor(MOSAIC_COLS.start),
      events: [{ model: "mistral-large-4", step: "write_line", detail: "Le Chonk wrote the intro line (simulated)", ms: 480 }],
    };
  },
  async guess(id, text, imageId) {
    if (imageId) text = `[photo] ${imageId}`;
    const r = rounds.get(id);
    if (!r || r.over) throw new Error("round over");
    await wait(450);
    const rank = imageId ? 40 + (hash(imageId) % 300) : rankFor(text);
    const label = labelFromRank(rank, TOTAL);
    r.guesses.push({ text, rank, label });
    r.won = rank === 1;
    r.over = r.won || r.guesses.length >= MAX;
    const best = Math.min(...r.guesses.map((g) => g.rank));
    return {
      guess_number: r.guesses.length,
      guesses_left: MAX - r.guesses.length,
      rank,
      best_rank: best,
      total: TOTAL,
      heat: heatFromRank(rank, TOTAL),
      label,
      won: r.won,
      over: r.over,
      hints: hints(text),
      mosaic: mosaicFor(MOSAIC_COLS[labelFromRank(best, TOTAL)]),
      events: [
        { model: "clipstral", step: "embed_text", detail: "Clipstral turned your phrase into 1,024 numbers (simulated)", ms: 180 + (hash(text) % 120) },
        { model: "clipstral", step: "search", detail: `Compared it with 5,000 photos; the hidden one landed at #${rank.toLocaleString("en-US")}`, ms: 4 },
      ],
    };
  },
  async chonk(id, moment) {
    const r = rounds.get(id)!;
    await wait(700);
    const last = r.guesses[r.guesses.length - 1];
    const L = LINES[r.lang];
    const line =
      moment === "hint" ? pick(L.hint, 0)
      : moment === "end" ? pick(r.won ? L.endWon : L.endLost, 0)
      : pick(L[last?.label ?? "cold"], r.guesses.length);
    return {
      line,
      hints_left: moment === "hint" ? 2 : undefined,
      events: [{ model: "mistral-large-4", step: "write_line", detail: moment === "guess" ? "Le Chonk read your guesses and wrote a line (simulated)" : moment === "hint" ? "Le Chonk looked at the photo and wrote a vague clue (simulated)" : "Le Chonk looked at the photo and your guesses (simulated)", ms: 640 }],
    };
  },
  async reveal(id) {
    const r = rounds.get(id)!;
    await wait(200);
    const squares = r.guesses.map((g) => SQUARE[g.label]).join("");
    return {
      target: TARGET,
      guesses: r.guesses,
      won: r.won,
      share: `Hot / Cold · ${r.won ? r.guesses.length : "X"}/${MAX}\n${squares}`,
      events: [],
    };
  },
  async giveUp(id) {
    const r = rounds.get(id);
    if (r) r.over = true;
  },
  async voice() {
    return null; // no voice in test mode
  },
  async transcribe() {
    throw new Error("voice needs the backend");
  },
};
