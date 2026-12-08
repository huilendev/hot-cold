import { img } from "@/lib/api";
import { TEMPERATURE_STEPS } from "@/lib/heat";
import { STRINGS } from "@/lib/i18n";
import type { Lang, RevealResponse } from "@/lib/types";
import GameTitle from "./GameTitle";

type HeaderGuess = Pick<RevealResponse["guesses"][number], "kind" | "label" | "text" | "thumb"> & { step: number };

export default function RoundHeader({ lang, roundId, maxGuesses, remaining, recordedGuesses }: {
  lang: Lang;
  roundId: string;
  maxGuesses: number;
  remaining: number;
  recordedGuesses: readonly HeaderGuess[];
}) {
  const t = STRINGS[lang];

  return (
    <header className="round-header">
      <GameTitle title={t.title} />
      <div className="lives-readout" role="group" aria-label={t.lives}>
        <div className="hearts">
          {Array.from({ length: maxGuesses }, (_, index) => {
            const spent = index >= remaining;
            const attempt = maxGuesses - 1 - index;
            const guess = spent ? recordedGuesses[attempt] : undefined;
            const heart = <span className="heart" data-spent={spent || undefined} aria-hidden="true" />;
            if (!guess) return <div key={index} className="life-slot">{heart}</div>;

            const id = `life-guess-${roundId}-${attempt}`;
            const guessText = guess.kind === "photo" ? t.photoGuess : guess.text;
            return (
              <div key={index} className="life-slot">
                <button
                  className="heart-trigger"
                  type="button"
                  popoverTarget={id}
                  aria-label={`${guessText}. ${t.temperatureReading(guess.label, guess.step)}`}
                >
                  {heart}
                </button>
                <div id={id} className="life-popover" popover="auto" data-temperature={guess.label}>
                  {guess.kind === "photo" && guess.thumb && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img className="life-thumb" src={img(guess.thumb)} alt="" loading="lazy" />
                  )}
                  <div className="life-guess">
                    <strong>{guessText}</strong>
                    <span className="life-result" aria-hidden="true">
                      {t.labels[guess.label]} <span className="life-score">{guess.step}/{TEMPERATURE_STEPS}</span>
                    </span>
                    <span className="sr-only">{t.temperatureReading(guess.label, guess.step)}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <span className="sr-only" role="status">{t.guessesLeft(remaining)}</span>
      </div>
    </header>
  );
}
