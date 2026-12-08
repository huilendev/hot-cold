import type { CSSProperties } from "react";
import { temperatureBand, TEMPERATURE_STEPS } from "@/lib/heat";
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
  best,
  title,
  bandText,
  valueText,
  bestText,
  celebrating = false,
}: {
  step: number;
  best: number;
  title: string;
  bandText?: string;
  valueText?: string;
  bestText?: string;
  celebrating?: boolean;
}) {
  const current = clampStep(step);
  const peak = clampStep(best);
  const fraction = `${current}/${TEMPERATURE_STEPS}`;
  const showPeak = peak > current;
  const reading = valueText ?? (bandText ? `${bandText} · ${fraction}` : fraction);
  const fill = { "--fill-end": `${(current / TEMPERATURE_STEPS) * 100}%` } as CSSProperties;

  return (
    <div
      className={`thermo ${styles.meter}`}
      data-temperature={temperatureBand(current)}
      data-filled={current > 0 || undefined}
      data-full={current === TEMPERATURE_STEPS || undefined}
      data-celebrating={(celebrating && current === TEMPERATURE_STEPS) || undefined}
      role="meter"
      aria-label={title}
      aria-valuemin={0}
      aria-valuemax={TEMPERATURE_STEPS}
      aria-valuenow={current}
      aria-valuetext={[reading, showPeak && bestText].filter(Boolean).join(". ")}
    >
      <div className={styles.gauge} aria-hidden="true">
        <div className={styles.case}>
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
        <span className={styles.reservoir}>
          <span className={styles.score}>{current}</span>
          {current > 0 && <LiquidPixels />}
        </span>
        <div className={styles.channel} data-thermometer-fill="" style={fill}>
          <div className={styles.rail}>
            <div className={styles.fluid}>
              <span className={styles.meniscus} />
              {current > 0 && <LiquidPixels />}
            </div>
          </div>
          <div className={styles.segments}>
            {segments.map((mark) => (
              <span className={styles.segment} data-thermometer-segment="" key={mark}>
                {showPeak && mark === peak && <span className={styles.best} title={bestText} />}
              </span>
            ))}
          </div>
          {current > 0 && bandText && (
            <span className={styles.bandLevel}>
              <span className={styles.band}>{bandText}</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
