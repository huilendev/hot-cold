import type { Label } from "./types";

// The page's background is the thermometer. Stops follow docs/API.md:
// heat = 1 - ln(rank) / ln(total). Colors are from the Mistral palette.
// Labels change at heat 0.1 / 0.25 / 0.5 / 0.75 (docs/API.md); the stops follow them
// and pass through light tones between blue and yellow so the mix never turns grey.
const STOPS: [number, string][] = [
  [0, "#044298"], // freezing: blue contrast
  [0.15, "#0082E6"], // cold: blue strong
  [0.21, "#B9DAFF"], // blue subtle
  [0.27, "#FDDD73"], // warm: yellow subtle
  [0.5, "#FF8204"], // hot: orange medium
  [0.75, "#FA500F"], // burning: orange strong
  [1, "#E51300"], // found: red strong
];

export const IDLE_BG = "#171722";

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex([r, g, b]: number[]) {
  return "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
}

export function heatColor(heat: number): string {
  const h = Math.min(1, Math.max(0, heat));
  for (let i = 1; i < STOPS.length; i++) {
    const [t1, c1] = STOPS[i];
    const [t0, c0] = STOPS[i - 1];
    if (h <= t1) {
      const k = (h - t0) / (t1 - t0);
      const a = hexToRgb(c0);
      const b = hexToRgb(c1);
      return rgbToHex(a.map((v, j) => v + (b[j] - v) * k));
    }
  }
  return STOPS[STOPS.length - 1][1];
}

// Dark ink on light backgrounds (yellows), white everywhere else.
export function inkFor(bg: string): string {
  const [r, g, b] = hexToRgb(bg).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.4 ? "#171722" : "#FFFFFF";
}

export function heatFromRank(rank: number, total: number): number {
  if (rank <= 1) return 1;
  return Math.round((1 - Math.log(rank) / Math.log(total)) * 1000) / 1000;
}

export function labelFromRank(rank: number, total: number): Label {
  if (rank <= 1) return "found";
  const heat = heatFromRank(rank, total);
  if (heat >= 0.75) return "burning";
  if (heat >= 0.5) return "hot";
  if (heat >= 0.25) return "warm";
  if (heat >= 0.1) return "cold";
  return "freezing";
}

export const SQUARE: Record<Label, string> = {
  freezing: "🟦",
  cold: "🟦",
  warm: "🟨",
  hot: "🟧",
  burning: "🟥",
  found: "🟩",
};

// Mosaic resolution by best label so far (docs/API.md).
export const MOSAIC_COLS: Record<Label | "start", number> = {
  start: 8,
  freezing: 8,
  cold: 12,
  warm: 18,
  hot: 28,
  burning: 44,
  found: 44,
};
