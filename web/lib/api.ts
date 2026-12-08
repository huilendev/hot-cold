import type { Api, GameEvent, Lang } from "./types";
import { mockApi } from "./mock";

const BASE = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");

async function json<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: typeof init?.body === "string" ? { "Content-Type": "application/json", ...init.headers } : init?.headers,
  });
  if (!res.ok) throw new Error(`${path} ${res.status}`);
  return res.json() as Promise<T>;
}

const realApi: Api = {
  mock: false,
  health: () => json("/api/health", { cache: "no-store", signal: AbortSignal.timeout(8000) }),
  round: (lang) => json("/api/round", {
    method: "POST",
    body: JSON.stringify({ lang, mode: "random" }),
    signal: AbortSignal.timeout(20000),
  }),
  guess: (round_id, text, image_id) =>
    json("/api/guess", { method: "POST", body: JSON.stringify(image_id ? { round_id, image_id } : { round_id, text }) }),
  chonk: (round_id, moment) => json("/api/chonk", { method: "POST", body: JSON.stringify({ round_id, moment }) }),
  reveal: (round_id) => json(`/api/reveal?round_id=${encodeURIComponent(round_id)}`),
  async giveUp(round_id) {
    await json("/api/give-up", { method: "POST", body: JSON.stringify({ round_id }) });
  },
};

// No NEXT_PUBLIC_API_URL → test mode with simulated answers.
export const api: Api = BASE ? realApi : mockApi;

// The backend serves its photos with relative URLs (/api/img/…); point them at the backend.
export const img = (url: string) => (url.startsWith("/") ? `${BASE}${url}` : url);
