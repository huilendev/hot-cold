// Mirrors docs/API.md. Change that file first if this has to change.

export type Lang = "en" | "es";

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

export type ModelName = "clipstral" | "mistral-large-4" | "voxtral" | "system";

export type GameEvent = {
  model: ModelName;
  step: string;
  detail: string;
  ms: number;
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
  hints_used?: number;
  share: string;
  events: GameEvent[];
};

export type TranscribeResponse = { text: string; events: GameEvent[] };

export type Health = { ready: boolean; status: string; progress: number; total: number; win_rank?: number };

export interface Api {
  health(): Promise<Health>;
  mock: boolean;
  round(lang: Lang): Promise<RoundResponse>;
  guess(roundId: string, text: string, imageId?: string): Promise<GuessResponse>;
  chonk(roundId: string, moment: ChonkMoment): Promise<ChonkResponse>;
  reveal(roundId: string): Promise<RevealResponse>;
  giveUp(roundId: string): Promise<void>;
  voice(text: string, lang: Lang): Promise<{ audio: Blob; events: GameEvent[] } | null>;
  transcribe(audio: Blob, lang: Lang): Promise<TranscribeResponse>;
}
