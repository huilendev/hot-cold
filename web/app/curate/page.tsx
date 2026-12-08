"use client";

// Hand-pick the photos the game uses. Not linked from the game: open /curate.
// Tap a photo to keep it, then download curated.json and put it in backend/.
import { useEffect, useMemo, useState } from "react";
import { img } from "@/lib/api";
import s from "./curate.module.css";

type Candidate = { id: string; thumb: string; url: string; answer: string; category: string; extra?: boolean };

const BASE = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");
const SAVED = "hot-cold-curate";
const GOAL = { min: 150, max: 250 };

function load(): string[] | null {
  try {
    const raw = localStorage.getItem(SAVED);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function save(ids: string[]) {
  try {
    localStorage.setItem(SAVED, JSON.stringify(ids));
  } catch {}
}

export default function Curate() {
  const [photos, setPhotos] = useState<Candidate[]>([]);
  const [kept, setKept] = useState<Set<string>>(new Set());
  const [category, setCategory] = useState("all");
  const [show, setShow] = useState<"all" | "kept" | "left" | "new">("all");
  const [zoom, setZoom] = useState<Candidate | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!BASE) {
      setError("This page needs the game server (NEXT_PUBLIC_API_URL).");
      return;
    }
    fetch(`${BASE}/api/candidates`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: { curated: string[]; photos: Candidate[] }) => {
        setPhotos(d.photos);
        setKept(new Set(load() ?? d.curated));
      })
      .catch(() => setError("The game server didn't answer. If it's waking up, try again in a few minutes."));
  }, []);

  useEffect(() => {
    if (photos.length) save([...kept]);
  }, [kept, photos.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setZoom(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const categories = useMemo(() => {
    const count = new Map<string, number>();
    photos.forEach((p) => count.set(p.category || "other", (count.get(p.category || "other") ?? 0) + 1));
    return [...count.entries()].sort((a, b) => b[1] - a[1]);
  }, [photos]);

  const visible = photos.filter(
    (p) =>
      (category === "all" || (p.category || "other") === category) &&
      (show === "all" || (show === "new" ? !!p.extra : (show === "kept") === kept.has(p.id))),
  );

  function toggle(id: string) {
    setKept((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function download() {
    const ids = photos.filter((p) => kept.has(p.id)).map((p) => p.id);
    const blob = new Blob([JSON.stringify(ids, null, 2) + "\n"], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "curated.json";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const n = kept.size;
  const status = n < GOAL.min ? `${GOAL.min - n} more to reach ${GOAL.min}` : n > GOAL.max ? `${n - GOAL.max} over ${GOAL.max}` : "Good amount";

  return (
    <main className={s.page}>
      <header className={s.head}>
        <div>
          <h1>Pick the photos</h1>
          <p>Tap to keep. Keep photos that are clear at a glance and fun to guess. Click the answer to see a photo bigger.</p>
        </div>
        <div className={s.count}>
          <strong>{n}</strong> kept of {photos.length}
          <span className={n >= GOAL.min && n <= GOAL.max ? s.ok : s.warn}>{status}</span>
          <button className={s.download} onClick={download} disabled={n < 20}>
            Download curated.json
          </button>
        </div>
      </header>

      <nav className={s.filters} aria-label="Filters">
        <div>
          {[["all", photos.length] as [string, number], ...categories].map(([c, k]) => (
            <button key={c} className={category === c ? s.on : ""} onClick={() => setCategory(c)}>
              {c} <span>{k}</span>
            </button>
          ))}
        </div>
        <div>
          {(["all", "kept", "left", "new"] as const).map((v) => (
            <button key={v} className={show === v ? s.on : ""} onClick={() => setShow(v)}>
              {v === "all" ? "Everything" : v === "kept" ? "Kept" : v === "left" ? "Not kept" : `New (${photos.filter((p) => p.extra).length})`}
            </button>
          ))}
          <button onClick={() => setKept(new Set())} disabled={!n}>
            Clear
          </button>
        </div>
      </nav>

      {error && <p className={s.error}>{error}</p>}

      <ul className={s.grid}>
        {visible.map((p) => (
          <li key={p.id} className={kept.has(p.id) ? s.kept : ""}>
            <button className={s.photo} onClick={() => toggle(p.id)} aria-pressed={kept.has(p.id)} aria-label={`Keep ${p.answer}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img(p.thumb)} alt="" loading="lazy" />
              <span className={s.mark} aria-hidden="true" />
            </button>
            <button className={s.answer} onClick={() => setZoom(p)}>
              {p.answer || p.id}
            </button>
          </li>
        ))}
      </ul>

      {zoom && (
        <div className={s.zoom} onClick={() => setZoom(null)} role="dialog" aria-label={zoom.answer}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={img(zoom.url)} alt={zoom.answer} />
          <p>
            {zoom.answer} · {zoom.category}
          </p>
          <button
            onClick={(e) => {
              e.stopPropagation();
              toggle(zoom.id);
            }}
          >
            {kept.has(zoom.id) ? "Kept · tap to drop" : "Keep"}
          </button>
        </div>
      )}
    </main>
  );
}
