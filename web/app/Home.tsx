import type { ReactNode } from "react";
import type { Label } from "@/lib/types";
import Chonk from "./Chonk";
import Dialogue from "./Dialogue";
import GameTitle from "./GameTitle";
import TemperaturePattern from "./TemperaturePattern";
import styles from "./Home.module.css";

export function GameBackground({ playing, temperature }: { playing: boolean; temperature?: Label }) {
  return (
    <div
      className={playing ? `${styles.rayField} round-background` : styles.rayField}
      data-temperature={playing ? temperature : undefined}
      aria-hidden="true"
    >
      <TemperaturePattern />
    </div>
  );
}

export default function Home({ title, helpOpen, rules, helpTitle, actions, children }: {
  title: string;
  helpOpen: boolean;
  rules: string[];
  helpTitle: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <main className={styles.home} data-help-open={helpOpen || undefined}>
      <div className={styles.content}>
        <div className={styles.helpArc} aria-hidden={!helpOpen} inert={!helpOpen}>
          <ol id="home-how" role="list" aria-label={`${helpTitle} · Le Chonk`}>
            {rules.map((rule, index) => (
              <li key={rule} style={{ transitionDelay: `${(helpOpen ? index : rules.length - 1 - index) * 100}ms` }}>
                <Dialogue message={rule} balloon />
              </li>
            ))}
          </ol>
        </div>
        <div className={styles.brand}>
          <Chonk size="hero" />
          <GameTitle title={title} interactive />
        </div>
        <div className={styles.controls}>
          {actions && <div className={styles.actions}>{actions}</div>}
          {children}
        </div>
      </div>
    </main>
  );
}
