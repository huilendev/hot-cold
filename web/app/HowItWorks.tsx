"use client";

import { useEffect, useRef } from "react";
import type { GameEvent, ModelName } from "@/lib/types";

export type LoggedGroup = { id: string; title: string; events: GameEvent[] };

const MODEL_NAME: Record<ModelName, string> = {
  clipstral: "Clipstral",
  "mistral-large-4": "Mistral Large 4",
  voxtral: "Voxtral",
  system: "Game",
};

export default function HowItWorks({
  open,
  onClose,
  groups,
  title,
  closeLabel,
  intro,
  empty,
  mockNote,
}: {
  open: boolean;
  onClose: () => void;
  groups: LoggedGroup[];
  title: string;
  closeLabel: string;
  intro: string[];
  empty: string;
  mockNote: string;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <>
      <div className={`scrim ${open ? "open" : ""}`} onClick={onClose} aria-hidden="true" />
      <aside id="how" className={`drawer ${open ? "open" : ""}`} aria-label={title} aria-hidden={!open} inert={!open}>
        <div className="drawer-head">
          <h2>{title}</h2>
          <button ref={closeRef} className="quiet" onClick={onClose}>
            {closeLabel}
          </button>
        </div>

        <div className="drawer-intro">
          {intro.map((p) => (
            <p key={p}>{p}</p>
          ))}
          {mockNote && <p className="note">{mockNote}</p>}
        </div>

        <div className="log" aria-live="polite">
          {groups.length === 0 && <p className="log-empty">{empty}</p>}
          {groups.map((g) => (
            <section key={g.id} className="log-group">
              <h3>{g.title}</h3>
              <ol>
                {g.events.map((e, i) => (
                  <li key={i} className={`ev ev-${e.model}`}>
                    <span className="ev-model">{MODEL_NAME[e.model]}</span>
                    <span className="ev-detail">{e.detail}</span>
                    <span className="ev-ms">{e.ms < 1000 ? `${e.ms} ms` : `${(e.ms / 1000).toFixed(1)} s`}</span>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      </aside>
    </>
  );
}
