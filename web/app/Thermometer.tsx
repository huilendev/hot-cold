import { useState, type CSSProperties } from "react";
import { temperatureBand, TEMPERATURE_STEPS } from "@/lib/heat";
import type { Label } from "@/lib/types";
import styles from "./Thermometer.module.css";

const segments = Array.from({ length: TEMPERATURE_STEPS }, (_, index) => index + 1);

function clampStep(step: number) {
  return Number.isFinite(step) ? Math.min(TEMPERATURE_STEPS, Math.max(0, Math.round(step))) : 0;
}

function LiquidPixels() {
  return (
    <span className={styles.pixels}>
      <span />
      <span />
      <span />
    </span>
  );
}

export default function Thermometer({
  step,
  previous,
  previousBand,
  previousBandText,
  previousValueText,
  title,
  band,
  bandText,
  valueText,
  celebrating = false,
}: {
  step: number;
  previous?: number;
  previousBand?: Label;
  previousBandText?: string;
  previousValueText?: string;
  title: string;
  band?: Label;
  bandText?: string;
  valueText?: string;
  celebrating?: boolean;
}) {
  const [tapPreview, setTapPreview] = useState(false);
  const current = clampStep(step);
  const prior = clampStep(previous ?? 0);
  const currentBand = band ?? temperatureBand(current);
  const priorBand = previousBand ?? temperatureBand(prior);
  const fraction = `${current}/${TEMPERATURE_STEPS}`;
  const showPrevious = prior > 0 && prior !== current && Boolean(previousBandText);
  const reading = valueText ?? (bandText ? `${bandText} · ${fraction}` : fraction);
  const levels = {
    "--current-level": current / TEMPERATURE_STEPS,
    "--previous-level": prior / TEMPERATURE_STEPS,
  } as CSSProperties;

  return (
    <div
      className={`thermo ${styles.meter}`}
      data-temperature={currentBand}
      data-filled={current > 0 || undefined}
      data-full={current === TEMPERATURE_STEPS || undefined}
      data-celebrating={(celebrating && current === TEMPERATURE_STEPS) || undefined}
    >
      <span
        className="sr-only"
        role="meter"
        aria-label={title}
        aria-valuemin={0}
        aria-valuemax={TEMPERATURE_STEPS}
        aria-valuenow={current}
        aria-valuetext={reading}
      />
      <div className={styles.gauge}>
        <div className={styles.case} aria-hidden="true">
          <svg className={styles.bulb} viewBox="0 0 100 100" focusable="false">
            <path
              className={styles.shell}
              d="M16 0 C16 10 13.84 17.08 10.27 22.18 A48.5 48.5 0 1 0 89.73 22.18 C86.16 17.08 84 10 84 0"
            />
            <path
              className={styles.bulbLiquid}
              d="M28 10 C28 18 24 23.5 20.1 29.06 A36.5 36.5 0 1 0 79.9 29.06 C76 23.5 72 18 72 10 Z"
            />
          </svg>
          <span className={styles.tube} />
        </div>
        <span className={styles.reservoir} aria-hidden="true">
          <span className={styles.score}>{current}</span>
          {current > 0 && <LiquidPixels />}
        </span>
        <div className={styles.channel} data-thermometer-fill="" style={levels}>
          <div className={styles.rail} aria-hidden="true">
            <div className={styles.fluid}>
              <span className={styles.meniscus} />
              {current > 0 && <LiquidPixels />}
            </div>
          </div>
          <div className={styles.segments} aria-hidden="true">
            {segments.map((mark) => (
              <span className={styles.segment} data-thermometer-segment="" key={mark} />
            ))}
          </div>
          {showPrevious && (
            <button
              type="button"
              className={styles.previous}
              aria-label={previousValueText ?? previousBandText}
              data-tapped={tapPreview || undefined}
              onClick={(event) => {
                const input = event.nativeEvent;
                if (input instanceof PointerEvent && input.pointerType === "touch") {
                  event.currentTarget.focus();
                  setTapPreview((active) => !active);
                }
              }}
              onBlur={() => setTapPreview(false)}
            />
          )}
          {current > 0 && bandText && (
            <>
              <span className={styles.currentMark} aria-hidden="true" />
              <span className={styles.bandLevel} aria-hidden="true">
                <span className={styles.band} data-temperature={currentBand}>{bandText}</span>
                {showPrevious && (
                  <span className={`${styles.band} ${styles.priorBand}`} data-temperature={priorBand}>
                    {previousBandText}
                  </span>
                )}
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
