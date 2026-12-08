import type { ReactNode } from "react";
import type { Label } from "@/lib/types";
import styles from "./Dialogue.module.css";

export default function Dialogue({
  character,
  message,
  detail,
  announcement,
  hintLabel,
  tone,
  muted = false,
  urgent = false,
  balloon = false,
}: {
  character?: ReactNode;
  message: string;
  detail?: string;
  announcement?: string;
  hintLabel?: string;
  tone?: Label;
  muted?: boolean;
  urgent?: boolean;
  balloon?: boolean;
}) {
  return (
    <>
      {character}
      <div
        className={`${styles.speech}${balloon ? ` ${styles.balloon}` : ""}`}
        data-temperature={tone}
        data-muted={muted || undefined}
      >
        <div
          className={`bubble ${styles.bubble}`}
          aria-live={balloon ? undefined : urgent ? "assertive" : "polite"}
          aria-atomic={balloon ? undefined : true}
        >
          {!balloon && (
            <div className={`dialogue-heading ${styles.heading}`}>
              <div className={styles.speaker}>Le Chonk</div>
              {hintLabel && <span className={styles.hintLabel}>{hintLabel}</span>}
            </div>
          )}
          <div className={styles.body}>
            <p className={styles.message}>{message}</p>
            {announcement && <span className="sr-only">{announcement}</span>}
            {detail && <p className={styles.message}>{detail}</p>}
          </div>
        </div>
      </div>
    </>
  );
}
