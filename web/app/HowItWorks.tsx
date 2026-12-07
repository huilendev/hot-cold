"use client";

import { useEffect, useRef, useState } from "react";
import { img } from "@/lib/api";
import type { GameEvent, ModelName } from "@/lib/types";

// One player action ("medusa", "Hint 1, please") and every model turn it triggered.
export type LoggedGroup = { id: string; title: string; events: GameEvent[] };

const MODEL_NAME: Record<ModelName, string> = {
  clipstral: "Clipstral",
  "mistral-large-4": "Mistral Large 4",
  system: "",
};

// Official logos go in web/public/logos/<model>.svg (clipstral.svg, mistral-large-4.svg).
// Until a file is there, the turn shows a lettered badge in the model's color.
const MONOGRAM: Record<ModelName, string> = { clipstral: "C", "mistral-large-4": "L4", system: "" };

function Avatar({ model }: { model: ModelName }) {
  const [logo, setLogo] = useState(model !== "system");
  if (model === "system") {
    // The game itself: plain code, drawn as a tiny pixel grid.
    return (
      <span className="avatar avatar-game" aria-hidden="true">
        {Array.from({ length: 9 }, (_, i) => (
          <i key={i} />
        ))}
      </span>
    );
  }
  return (
    <span className="avatar" aria-hidden="true">
      {logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/logos/${model}.svg`} alt="" onError={() => setLogo(false)} />
      ) : (
        MONOGRAM[model]
      )}
    </span>
  );
}

function seconds(ms: number) {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

function Turn({ e, cont, gameName, noModel, thoughtFor, closest }: {
  e: GameEvent;
  cont: boolean; // same model as the turn above: no repeated logo and name
  gameName: string;
  noModel: string;
  thoughtFor: (s: string) => string;
  closest: string;
}) {
  const name = e.model === "system" ? gameName : MODEL_NAME[e.model];
  return (
    <article className={`turn m-${e.model} ${cont ? "cont" : ""}`}>
      {cont ? <span /> : <Avatar model={e.model} />}
      <div className="turn-body">
        <header className="turn-head">
          {!cont && <span className="turn-name">{name}</span>}
          {!cont && e.model === "system" && <span className="turn-meta">{noModel}</span>}
          {e.ms > 0 && <span className="turn-meta">{seconds(e.ms)}</span>}
        </header>
        {e.thinking && (
          <details className="think">
            <summary>{thoughtFor(seconds(e.ms))}</summary>
            <p>{e.thinking}</p>
          </details>
        )}
        <p className="turn-detail">{e.detail}</p>
        {e.images && e.images.length > 0 && (
          <ul className="turn-photos" aria-label={closest}>
            {e.images.map((im) => (
              <li key={im.id}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img(im.thumb)} alt="" loading="lazy" />
              </li>
            ))}
          </ul>
        )}
        {e.link?.url && (
          <a className="turn-link" href={e.link.url} target="_blank" rel="noreferrer">
            {e.link.text}
          </a>
        )}
        {e.output && <p className={`turn-out ${e.step === "write_line" || e.step === "fallback" ? "said" : ""}`}>{e.output}</p>}
      </div>
    </article>
  );
}

export default function HowItWorks({
  open,
  onClose,
  groups,
  title,
  closeLabel,
  intro,
  empty,
  mockNote,
  you,
  gameName,
  noModel,
  thoughtFor,
  closest,
}: {
  open: boolean;
  onClose: () => void;
  groups: LoggedGroup[];
  title: string;
  closeLabel: string;
  intro: string[];
  empty: string;
  mockNote: string;
  you: string;
  gameName: string;
  noModel: string;
  thoughtFor: (s: string) => string;
  closest: string;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Like a chat: newest turn at the bottom, scrolled into view.
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [groups, open]);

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

        <div className="log" ref={logRef} aria-live="polite">
          <div className="drawer-intro">
            {intro.map((p) => (
              <p key={p}>{p}</p>
            ))}
            {mockNote && <p className="note">{mockNote}</p>}
          </div>
          {groups.length === 0 && <p className="log-empty">{empty}</p>}
          {groups.map((g) => (
            <section key={g.id} className="exchange">
              <p className="you" aria-label={you}>
                {g.title}
              </p>
              {g.events.map((e, i) => (
                <Turn key={i} e={e} cont={i > 0 && g.events[i - 1].model === e.model} gameName={gameName} noModel={noModel} thoughtFor={thoughtFor} closest={closest} />
              ))}
            </section>
          ))}
        </div>
      </aside>
    </>
  );
}
