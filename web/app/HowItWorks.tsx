"use client";

import { useEffect, useRef, useState } from "react";
import { img } from "@/lib/api";
import type { GameEvent, Image, ModelName } from "@/lib/types";
import Button from "./Button";
import styles from "./how-it-works.module.css";

// One player action ("medusa", "Hint 1, please") and every model turn it triggered.
export type LoggedGroup = { id: string; title: string; events: GameEvent[] };

type PhotoChoices = {
  photos: Image[];
  title: string;
  note: string;
  label: string;
  onPick: (photo: Image) => void;
  isDisabled: (photo: Image) => boolean;
};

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
      <span className={`${styles.avatar} ${styles.gameAvatar}`} aria-hidden="true">
        {Array.from({ length: 9 }, (_, i) => (
          <i key={i} />
        ))}
      </span>
    );
  }
  return (
    <span className={styles.avatar} aria-hidden="true">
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

function Turn({ e, cont, gameName, noModel, thoughtFor, closest, hidePhotos }: {
  e: GameEvent;
  cont: boolean; // same model as the turn above: no repeated logo and name
  gameName: string;
  noModel: string;
  thoughtFor: (s: string) => string;
  closest: string;
  hidePhotos: boolean;
}) {
  const name = e.model === "system" ? gameName : MODEL_NAME[e.model];
  return (
    <article className={styles.turn} data-model={e.model}>
      {!cont && <Avatar model={e.model} />}
      <div className={styles.turnBody}>
        {(!cont || (e.ms > 0 && !e.thinking)) && (
          <header className={styles.turnHeader}>
            {!cont && <strong>{name}</strong>}
            {!cont && e.model === "system" && <span className={styles.muted}>{noModel}</span>}
            {e.ms > 0 && !e.thinking && <span className={styles.turnTime}>{seconds(e.ms)}</span>}
          </header>
        )}
        <p>{e.detail}</p>
        {e.thinking && (
          <details className={styles.thinking}>
            <summary>{thoughtFor(seconds(e.ms))}</summary>
            <p>{e.thinking}</p>
          </details>
        )}
        {!hidePhotos && e.images && e.images.length > 0 && (
          <ul className={styles.photos} role="list" aria-label={closest}>
            {e.images.map((im) => (
              <li key={im.id}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img(im.thumb)} alt="" loading="lazy" />
              </li>
            ))}
          </ul>
        )}
        {e.link?.url && (
          <a className={styles.turnLink} href={e.link.url} target="_blank" rel="noreferrer">
            {e.link.text}
          </a>
        )}
        {e.output && (
          <p className={styles.output} data-technical={(e.step !== "write_line" && e.step !== "fallback") || undefined}>
            {e.output}
          </p>
        )}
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
  rules,
  activityTitle,
  intro,
  empty,
  mockNote,
  you,
  gameName,
  noModel,
  thoughtFor,
  closest,
  photoChoices,
}: {
  open: boolean;
  onClose: () => void;
  groups: LoggedGroup[];
  title: string;
  closeLabel: string;
  rules: string[];
  activityTitle: string;
  intro: string[];
  empty: string;
  mockNote: string;
  you: string;
  gameName: string;
  noModel: string;
  thoughtFor: (s: string) => string;
  closest: string;
  photoChoices?: PhotoChoices;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement;
    const panel = drawer.current;
    closeButton.current?.focus({ preventScroll: true });

    return () => {
      if (
        opener instanceof HTMLElement && opener.isConnected &&
        (document.activeElement === document.body || panel?.contains(document.activeElement))
      ) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const photos = photoChoices?.photos;
  const matchingSearch = photos?.length
    ? groups.flatMap((group) => group.events).findLast((event) =>
      event.step === "search" && event.images?.length === photos.length &&
      event.images.every((photo, index) => photo.id === photos[index].id)
    )
    : undefined;

  return (
    <div className={styles.shell} data-open={open || undefined}>
      <aside
        id="how"
        ref={drawer}
        className={styles.drawer}
        aria-labelledby="how-title"
        inert={!open}
      >
        <header className={styles.header}>
          <h2 id="how-title">{title}</h2>
          <Button variant="tertiary" ref={closeButton} onClick={onClose}>
            {closeLabel}
          </Button>
        </header>

        <div className={styles.content}>
          {photoChoices && photoChoices.photos.length > 0 && (
            <section className={styles.section} aria-labelledby="photo-choices-title">
              <h3 id="photo-choices-title">{photoChoices.title}</h3>
              <p className={styles.muted}>{photoChoices.note}</p>
              <ul className={styles.photos} role="list">
                {photoChoices.photos.map((photo, index) => (
                  <li key={photo.id}>
                    <Button
                      variant="photo"
                      onClick={() => photoChoices.onPick(photo)}
                      disabled={photoChoices.isDisabled(photo)}
                      title={photoChoices.label}
                      aria-label={`${photoChoices.label} (${index + 1}/${photoChoices.photos.length})`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={img(photo.thumb)} alt="" width={photo.width} height={photo.height} loading="lazy" />
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {rules.length > 0 && (
            <ol className={styles.rules}>
              {rules.map((rule) => <li key={rule}>{rule}</li>)}
            </ol>
          )}

          {(intro.length > 0 || mockNote) && (
            <div className={styles.intro}>
              {intro.map((p) => <p key={p}>{p}</p>)}
              {mockNote && <p>{mockNote}</p>}
            </div>
          )}

          <section className={styles.section} aria-labelledby="how-activity-title">
            <h3 id="how-activity-title">{activityTitle}</h3>
            {groups.length === 0 && <p className={styles.muted}>{empty}</p>}
            {groups.map((g) => (
              <section key={g.id} className={styles.exchange}>
                <h4 className={styles.action}>
                  <span className={styles.muted}>{you}</span>
                  {g.title}
                </h4>
                {g.events.map((e, i) => (
                  <Turn
                    key={i}
                    e={e}
                    cont={i > 0 && g.events[i - 1].model === e.model}
                    gameName={gameName}
                    noModel={noModel}
                    thoughtFor={thoughtFor}
                    closest={closest}
                    hidePhotos={e === matchingSearch}
                  />
                ))}
              </section>
            ))}
          </section>
        </div>
      </aside>
    </div>
  );
}
