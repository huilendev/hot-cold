// Mirrors docs/API.md. Change that file first if this has to change.

export const MAX_ROUND_GUESSES = 5;
export const MAX_ROUND_HINTS = 1;

export type Lang = "en" | "fr";

export type Label = "found" | "burning" | "hot" | "warm" | "cold" | "freezing";

export type Image = {
  id: string;
  url: string;
  thumb: string;
  width: number;
  height: number;
  blur_hash?: string;
  credit?: { name: string; url: string };
};

export type Mosaic = { cols: number; rows: number; colors: string[] };

export type ModelName = "clipstral" | "mistral-large-4" | "system";

export type GameEvent = {
  model: ModelName;
  step: string;
  detail: string; // what the model did, in plain words
  ms: number;
  thinking?: string; // Mistral Large 4's reasoning (answer blacked out while the round is on)
  output?: string; // what came out: Le Chonk's line, a decision, a transcript, a rank
  images?: Image[]; // Clipstral's closest photos
  link?: { url: string; text: string }; // e.g. the photo's author, shown at the end
};

export type RoundResponse = {
  round_id: string;
  total: number;
  max_guesses: number;
  max_hints?: number;
  intro: string;
  mosaic?: Mosaic;
  events: GameEvent[];
};

export type GuessResponse = {
  guess_number: number;
  guesses_left: number;
  rank: number;
  best_rank: number;
  total: number;
  heat: number;
  label: Label;
  won: boolean;
  over: boolean;
  hints: Image[];
  mosaic?: Mosaic;
  events: GameEvent[];
};

export type ChonkMoment = "guess" | "hint" | "end";

export type ChonkResponse = { line: string; events: GameEvent[]; hints_left?: number };

export type RevealResponse = {
  target: Image;
  guesses: { text: string; rank: number; label: Label; kind?: "text" | "photo"; thumb?: string }[];
  won: boolean;
  answer?: string;
  hints_used?: number;
  share: string;
  events: GameEvent[];
};


export type Health = { ready: boolean; status: string; progress: number; total: number; win_rank?: number };

export interface Api {
  health(): Promise<Health>;
  mock: boolean;
  round(lang: Lang): Promise<RoundResponse>;
  guess(roundId: string, text: string, imageId?: string): Promise<GuessResponse>;
  chonk(roundId: string, moment: ChonkMoment): Promise<ChonkResponse>;
  reveal(roundId: string): Promise<RevealResponse>;
  giveUp(roundId: string): Promise<void>;
}
