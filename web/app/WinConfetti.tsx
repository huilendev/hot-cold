import type { CSSProperties } from "react";
import styles from "./WinConfetti.module.css";

const colors = ["var(--hot)", "var(--cold)", "var(--success)"];

// Travel, rise, fall, rotation, and delay for each piece in a burst.
const trajectories = [
  [9, 44, 73, 135, 0],
  [23, 29, 94, -210, 28],
  [36, 54, 58, 220, 9],
  [49, 32, 104, -154, 35],
  [62, 45, 88, 280, 16],
  [77, 22, 114, -245, 45],
  [92, 60, 63, 194, 0],
  [108, 36, 80, -295, 21],
  [127, 19, 110, 162, 39],
  [148, 47, 96, -268, 12],
];

export default function WinConfetti() {
  return (
    <span aria-hidden="true" className={styles.confetti} data-win-confetti="">
      {(["left", "right"] as const).map((side, sideIndex) => (
        <span key={side} className={`${styles.origin} ${styles[side]}`}>
          {trajectories.map(([travel, rise, fall, spin, delay], index) => (
            <span
              key={travel}
              className={styles.piece}
              style={{
                "--piece-color": colors[(index + 2 * sideIndex) % colors.length],
                "--piece-travel": `${side === "left" ? travel : -travel}px`,
                "--piece-rise": `${-rise}px`,
                "--piece-fall": `${fall}px`,
                "--piece-spin": `${side === "left" ? spin : -spin}deg`,
                "--piece-delay": `${delay + sideIndex * 17}ms`,
              } as CSSProperties}
            />
          ))}
        </span>
      ))}
    </span>
  );
}
