"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { img } from "@/lib/api";
import type { GameEvent, Image, ModelName } from "@/lib/types";
import Button from "./Button";
import styles from "./how-it-works.module.css";

// One player action ("medusa", "Hint 1, please") and every model turn it triggered.
export type LoggedGroup = { id: string; title: string; events: GameEvent[]; setup?: boolean };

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
        {!cont && (
          <header className={styles.turnHeader}>
            <strong>{name}</strong>
            {e.model === "system" && <span className={styles.muted}>{noModel}</span>}
          </header>
        )}
        <p>
          {e.detail}
          {e.ms > 0 && !e.thinking && (
            <>
              {"\u00a0"}
              <span className={styles.turnTime}>{seconds(e.ms)}</span>
            </>
          )}
        </p>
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
  empty,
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
  empty: string;
  you: string;
  gameName: string;
  noModel: string;
  thoughtFor: (s: string) => string;
  closest: string;
  photoChoices?: PhotoChoices;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) closeButton.current?.focus({ preventScroll: true });
  }, [open]);

  function handleKeys(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    } else if (event.key === "Tab") {
      const controls = [...event.currentTarget.querySelectorAll<HTMLElement>("button:not([disabled]), a[href], summary")];
      const from = event.shiftKey ? controls[0] : controls.at(-1);
      const to = event.shiftKey ? controls.at(-1) : controls[0];
      if (document.activeElement === from) {
        event.preventDefault();
        to?.focus();
      }
    }
  }

  const activity = groups.some((group) => !group.setup) ? groups.toReversed() : [];
  const photos = photoChoices?.photos;
  const matchingSearch = photos?.length
    ? groups.flatMap((group) => group.events).findLast((event) =>
      event.step === "search" && event.images?.length === photos.length &&
      event.images.every((photo, index) => photo.id === photos[index].id)
    )
    : undefined;

  return (
    <div className={styles.shell} data-open={open || undefined}>
      <div className={styles.backdrop} aria-hidden="true" onClick={onClose} />
      <aside
        id="how"
        className={styles.drawer}
        role="dialog"
        aria-modal="true"
        aria-labelledby="how-title"
        inert={!open}
        onKeyDown={handleKeys}
      >
        <header className={styles.header}>
          <h2 id="how-title">{title}</h2>
          <Button ref={closeButton} className={styles.close} variant="tertiary" onClick={onClose} aria-label={closeLabel}>
            <span aria-hidden="true">×</span>
          </Button>
        </header>

        <div className={styles.content}>
          {photoChoices && photoChoices.photos.length > 0 && (
            <section className={styles.section} aria-labelledby="photo-choices-title">
              <h3 id="photo-choices-title">{photoChoices.title}</h3>
              <p>{photoChoices.note}</p>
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

          {activity.length === 0 ? (
            <p className={styles.muted}>{empty}</p>
          ) : (
            <ol className={styles.activity} role="list">
              {activity.map((group) => (
                <li key={group.id} className={styles.exchange}>
                  <h3 className={styles.action}>
                    {!group.setup && <span className={styles.muted}>{you}</span>}
                    {group.title}
                  </h3>
                  {group.events.map((event, index) => (
                    <Turn
                      key={index}
                      e={event}
                      cont={index > 0 && group.events[index - 1].model === event.model}
                      gameName={gameName}
                      noModel={noModel}
                      thoughtFor={thoughtFor}
                      closest={closest}
                      hidePhotos={event === matchingSearch}
                    />
                  ))}
                </li>
              ))}
            </ol>
          )}
        </div>
      </aside>
    </div>
  );
}
