import type { Label } from "./types";

export const TEMPERATURE_STEPS = 15;

// The backend reports heat to three decimal places and is authoritative about the band.
const TEMPERATURE_RANGES = {
  cold: { firstStep: 2, steps: 3, lower: 100, upper: 250 },
  warm: { firstStep: 5, steps: 4, lower: 250, upper: 500 },
  hot: { firstStep: 9, steps: 4, lower: 500, upper: 750 },
  burning: { firstStep: 13, steps: 2, lower: 750, upper: 1000 },
};

export function temperatureStep(heat: number, label: Label): number {
  if (label === "found") return TEMPERATURE_STEPS;
  if (label === "freezing") return 1;

  const { firstStep, steps, lower, upper } = TEMPERATURE_RANGES[label];
  const progress = Number.isNaN(heat) ? 0 : (heat * 1000 - lower) / (upper - lower);
  const offset = Math.floor(progress * steps);
  return firstStep + Math.max(0, Math.min(steps - 1, offset));
}

export function temperatureBand(step: number): Label | undefined {
  if (step === 1) return "freezing";
  if (step === TEMPERATURE_STEPS) return "found";

  const bands = ["cold", "warm", "hot", "burning"] as const;
  return bands.find((band) => {
    const { firstStep, steps } = TEMPERATURE_RANGES[band];
    return step >= firstStep && step < firstStep + steps;
  });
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
