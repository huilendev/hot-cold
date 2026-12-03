"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, img } from "@/lib/api";
import { heatColor, heatFromRank, IDLE_BG, inkFor, SQUARE } from "@/lib/heat";
import { formatNumber, STRINGS } from "@/lib/i18n";
import type { ChonkMoment, GameEvent, GuessResponse, Health, Image, Label, Lang, Mosaic, RevealResponse } from "@/lib/types";
import { toWav } from "@/lib/wav";
import HowItWorks, { type LoggedGroup } from "./HowItWorks";
import MosaicView from "./MosaicView";

type Phase = "start" | "loading" | "playing" | "over";
type Guess = { text: string; rank: number; label: Label; kind?: "text" | "photo"; thumb?: string };

const MAX_RECORD_MS = 10000;

export default function Game() {
  const [lang, setLang] = useState<Lang>("en");
  const [phase, setPhase] = useState<Phase>("start");
  const [roundId, setRoundId] = useState("");
  const [total, setTotal] = useState(0);
  const [maxGuesses, setMaxGuesses] = useState(8);
  const [guesses, setGuesses] = useState<Guess[]>([]);
  const [last, setLast] = useState<GuessResponse | null>(null);
  const [mosaic, setMosaic] = useState<Mosaic | null>(null);
  const [line, setLine] = useState("");
  const [thinking, setThinking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [hintsLeft, setHintsLeft] = useState(3);
  const [hints, setHints] = useState<string[]>([]);
  const [reveal, setReveal] = useState<RevealResponse | null>(null);
  const [gaveUp, setGaveUp] = useState(false);
  const [error, setError] = useState("");
  const [drawer, setDrawer] = useState(false);
  const [log, setLog] = useState<LoggedGroup[]>([]);
  const [mic, setMic] = useState<"idle" | "recording" | "transcribing">("idle");
  const [copied, setCopied] = useState(false);

  const t = STRINGS[lang];
  const inputRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);

  const [health, setHealth] = useState<Health | null>(null);

  useEffect(() => {
    if (navigator.language?.toLowerCase().startsWith("es")) setLang("es");
  }, []);

  // While the backend builds its photo bank (first start in the cloud), show its progress.
  useEffect(() => {
    let stop = false;
    const poll = async () => {
      try {
        const h = await api.health();
        if (stop) return;
        setHealth(h);
        if (!h.ready) setTimeout(poll, 10000);
      } catch {
        if (!stop) setTimeout(poll, 10000);
      }
    };
    void poll();
    return () => {
      stop = true;
    };
  }, []);
  const preparing = health !== null && !health.ready;

  const playing = phase === "playing" || phase === "over";
  const bg = playing && last ? heatColor(last.heat) : IDLE_BG;
  const ink = inkFor(bg);
  const bestRank = guesses.length ? Math.min(...guesses.map((g) => g.rank)) : 0;
  const prev = guesses.length > 1 ? guesses[guesses.length - 2] : null;

  const logEvents = useCallback((title: string, events: GameEvent[]) => {
    if (!events?.length) return;
    setLog((p) => {
      if (p[0]?.title === title) return [{ ...p[0], events: [...p[0].events, ...events] }, ...p.slice(1)];
      return [{ id: `${Date.now()}-${Math.random()}`, title, events }, ...p];
    });
  }, []);

  const askChonk = useCallback(
    async (id: string, moment: ChonkMoment, group: string) => {
      setThinking(true);
      try {
        const res = await api.chonk(id, moment);
        setLine(res.line);
        logEvents(group, res.events);
        if (moment === "hint") {
          setHints((h) => [...h, res.line]);
          if (typeof res.hints_left === "number") setHintsLeft(res.hints_left);
          else setHintsLeft((n) => n - 1);
        }
      } catch {
        // Le Chonk is optional; the game goes on.
      } finally {
        setThinking(false);
      }
    },
    [logEvents],
  );

  async function start() {
    setPhase("loading");
    setError("");
    setGuesses([]);
    setLast(null);
    setReveal(null);
    setGaveUp(false);
    setHints([]);
    setHintsLeft(3);
    setText("");
    setLog([]);
    try {
      const r = await api.round(lang);
      setRoundId(r.round_id);
      setTotal(r.total);
      setMaxGuesses(r.max_guesses);
      setHintsLeft(r.max_hints ?? 3);
      setMosaic(r.mosaic ?? null);
      setLine(r.intro);
      setPhase("playing");
      logEvents(lang === "es" ? "Nueva ronda" : "New round", r.events);
      setTimeout(() => inputRef.current?.focus(), 50);
    } catch {
      setError(t.error);
      setPhase("start");
    }
  }

  async function finish(group: string) {
    const [rev] = await Promise.all([api.reveal(roundId), askChonk(roundId, "end", group)]);
    setReveal(rev);
    setPhase("over");
  }

  async function submitGuess(phrase: string, photo?: Image) {
    const clean = phrase.trim().slice(0, 200);
    if ((!clean && !photo) || busy || phase !== "playing") return;
    if (!photo && guesses.some((g) => g.kind !== "photo" && g.text.toLowerCase() === clean.toLowerCase())) {
      setError(t.dupe);
      return;
    }
    setBusy(true);
    setError("");
    const shown = photo ? t.photoGuess : clean;
    const group = `${lang === "es" ? "Intento" : "Guess"} ${guesses.length + 1}: “${shown}”`;
    try {
      const g = await api.guess(roundId, clean, photo?.id);
      setLast(g);
      if (g.mosaic) setMosaic(g.mosaic);
      setGuesses((p) => [
        ...p,
        photo
          ? { text: t.photoGuess, rank: g.rank, label: g.label, kind: "photo", thumb: photo.thumb }
          : { text: clean, rank: g.rank, label: g.label, kind: "text" },
      ]);
      if (!photo) setText("");
      logEvents(group, g.events);
      if (g.over) await finish(group);
      else {
        void askChonk(roundId, "guess", group);
        inputRef.current?.focus();
      }
    } catch {
      setError(t.error);
    } finally {
      setBusy(false);
    }
  }

  async function askHint() {
    if (hintsLeft <= 0 || thinking) return;
    await askChonk(roundId, "hint", `${lang === "es" ? "Pista" : "Hint"} ${hints.length + 1}`);
  }

  async function giveUp() {
    if (busy) return;
    setBusy(true);
    try {
      await api.giveUp(roundId);
      setGaveUp(true);
      await finish(lang === "es" ? "Me rindo" : "Gave up");
    } catch {
      setError(t.error);
    } finally {
      setBusy(false);
    }
  }

  async function toggleMic() {
    if (mic === "recording") {
      recorderRef.current?.stop();
      return;
    }
    setError("");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError(t.micBlocked);
      return;
    }
    const recorder = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = async () => {
      stream.getTracks().forEach((tr) => tr.stop());
      setMic("transcribing");
      try {
        const wav = await toWav(new Blob(chunks, { type: recorder.mimeType || "audio/webm" }));
        const res = await api.transcribe(wav, lang);
        logEvents(`${lang === "es" ? "Voz" : "Voice"}: “${res.text}”`, res.events);
        setMic("idle");
        if (res.text) void submitGuess(res.text);
        else setError(t.voiceFailed);
      } catch {
        setMic("idle");
        setError(t.voiceFailed);
      }
    };
    recorderRef.current = recorder;
    recorder.start();
    setMic("recording");
    setTimeout(() => recorder.state === "recording" && recorder.stop(), MAX_RECORD_MS);
  }

  async function copyShare() {
    if (!reveal) return;
    await navigator.clipboard.writeText(reveal.share);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  const totalText = formatNumber(total, lang);
  const trend =
    last && prev ? (last.rank < prev.rank ? t.warmer : last.rank > prev.rank ? t.colder : t.same) : "";

  return (
    <div className="stage" style={{ "--bg": bg, "--ink": ink } as React.CSSProperties}>
      <header className="bar">
        <span className="brand">{t.title}</span>
        <div className="bar-actions">
          <button className="quiet" onClick={() => setLang(lang === "en" ? "es" : "en")} lang={lang === "en" ? "es" : "en"}>
            {t.lang}
          </button>
          <button className="quiet strong" onClick={() => setDrawer(true)} aria-expanded={drawer} aria-controls="how">
            {t.howItWorks}
          </button>
        </div>
      </header>

      {(phase === "start" || phase === "loading") && (
        <main className="col intro">
          <Chonk />
          <h1 className="pitch">{t.pitch}</h1>
          <p className="rules">{t.rules}</p>
          <button className="primary" onClick={start} disabled={phase === "loading" || preparing}>
            {phase === "loading" ? t.starting : t.start}
          </button>
          {preparing && health && (
            <p className="note" role="status">
              {health.status.startsWith("Failed") ? t.failed : t.preparing(health.status, Math.round(health.progress * 100))}
            </p>
          )}
          {api.mock && <p className="note">{t.mockNote}</p>}
          {error && <p className="error" role="alert">{error}</p>}
        </main>
      )}

      {playing && (
        <main className="play">
          <section className="picture">
            {mosaic && (
              <MosaicView
                mosaic={mosaic}
                photo={phase === "over" && reveal ? img(reveal.target.url) : undefined}
                label={t.mosaicLabel}
              />
            )}
            {phase === "over" && reveal?.target.credit ? (
              <p className="caption">
                <a href={reveal.target.credit.url} target="_blank" rel="noreferrer">
                  {t.photoBy(reveal.target.credit.name)}
                </a>
              </p>
            ) : (
              <p className="caption">{t.mosaicNote}</p>
            )}
          </section>

          <section className="panel">
            <div className="host" aria-live="polite">
              <Chonk thinking={thinking} />
              <p className={`bubble ${thinking ? "is-thinking" : ""}`}>{thinking ? t.thinking : line}</p>
            </div>

            {phase === "over" && reveal ? (
              <div className="result">
                <h1 className="verdict">
                  {reveal.won ? t.revealWon(reveal.guesses.length) : gaveUp ? t.revealGaveUp : t.revealLost}
                </h1>
                <p className="squares" aria-hidden="true">{reveal.guesses.map((g) => SQUARE[g.label]).join("")}</p>
                <div className="actions">
                  <button className="primary" onClick={start}>{t.playAgain}</button>
                  {reveal.guesses.length > 0 && (
                    <button className="secondary" onClick={copyShare}>{copied ? t.copied : t.copyResult}</button>
                  )}
                </div>
              </div>
            ) : (
              <>
                <div className="status" aria-live="polite">
                  {last ? (
                    <>
                      <p className="label">{t.labels[last.label]}</p>
                      <p className="sentence">
                        {t.rankSentence(formatNumber(last.rank, lang), totalText)} {trend}{" "}
                        {bestRank < last.rank ? t.best(formatNumber(bestRank, lang)) : ""}
                      </p>
                    </>
                  ) : (
                    <p className="sentence">{t.rules}</p>
                  )}
                </div>

                <Thermometer
                  heat={last?.heat ?? null}
                  best={bestRank ? heatFromRank(bestRank, total) : null}
                  labels={t.labels}
                  title={t.thermo}
                />

                <form
                  className="ask"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submitGuess(text);
                  }}
                >
                  <label htmlFor="guess" className="sr-only">{t.placeholder}</label>
                  <input
                    id="guess"
                    ref={inputRef}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder={mic === "recording" ? t.listening : mic === "transcribing" ? t.transcribing : t.placeholder}
                    maxLength={200}
                    autoComplete="off"
                    disabled={busy || mic !== "idle"}
                  />
                  {!api.mock && (
                    <button
                      type="button"
                      className={`secondary mic ${mic === "recording" ? "on" : ""}`}
                      onClick={toggleMic}
                      disabled={busy || mic === "transcribing"}
                      aria-pressed={mic === "recording"}
                    >
                      {mic === "recording" ? t.stop : t.speak}
                    </button>
                  )}
                  <button type="submit" className="primary" disabled={busy || !text.trim()}>
                    {busy ? t.guessing : t.guess}
                  </button>
                </form>

                {guesses.length === 0 && (
                  <div className="suggest">
                    <span>{t.tryThese}</span>
                    {t.suggestions.map((s) => (
                      <button key={s} className="chip" onClick={() => submitGuess(s)} disabled={busy}>
                        {s}
                      </button>
                    ))}
                  </div>
                )}

                <div className="under-ask">
                  <span>{t.guessesLeft(last ? last.guesses_left : maxGuesses)}</span>
                  <span className="links">
                    {hintsLeft > 0 && guesses.length >= 1 && (
                      <button className="link" onClick={askHint} disabled={thinking}>{t.hint(hintsLeft)}</button>
                    )}
                    {guesses.length >= 1 && (
                      <button className="link" onClick={giveUp} disabled={busy}>{t.giveUp}</button>
                    )}
                  </span>
                </div>
                {error && <p className="error" role="alert">{error}</p>}

                {hints.length > 0 && (
                  <section className="clues">
                    <h2>{t.hintsTitle}</h2>
                    <ol>
                      {hints.map((h, i) => (
                        <li key={i}>{h}</li>
                      ))}
                    </ol>
                  </section>
                )}

                {last && last.hints.length > 0 && (
                  <section className="hints">
                    <h2>{t.yourPhraseFound}</h2>
                    <p className="hints-note">{t.hintsNote} {t.pickPhoto}</p>
                    <ul>
                      {last.hints.map((photo) => (
                        <li key={photo.id}>
                          <button
                            className="pick"
                            onClick={() => submitGuess("", photo)}
                            disabled={busy || guesses.some((g) => g.thumb === photo.thumb)}
                            title={t.photoGuess}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={img(photo.thumb)} alt={t.photoGuess} width={photo.width} height={photo.height} loading="lazy" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </>
            )}

            {(reveal?.guesses ?? guesses).length > 0 && (
              <GuessList
                title={t.yourGuesses}
                guesses={reveal?.guesses ?? guesses}
                lang={lang}
                labels={t.labels}
                photoLabel={t.photoGuess}
              />
            )}
          </section>
        </main>
      )}

      <HowItWorks
        open={drawer}
        onClose={() => setDrawer(false)}
        groups={log}
        title={t.howItWorks}
        closeLabel={t.close}
        intro={t.howIntro}
        empty={t.noEvents}
        mockNote={api.mock ? t.mockNote : ""}
      />
    </div>
  );
}

function Thermometer({
  heat,
  best,
  labels,
  title,
}: {
  heat: number | null;
  best: number | null;
  labels: Record<Label, string>;
  title: string;
}) {
  const order: Label[] = ["freezing", "cold", "warm", "hot", "burning"];
  return (
    <div className="thermo" role="meter" aria-label={title} aria-valuemin={0} aria-valuemax={1} aria-valuenow={heat ?? 0}>
      <div className="thermo-bar">
        {best !== null && <span className="thermo-best" style={{ left: `${best * 100}%` }} />}
        {heat !== null && <span className="thermo-now" style={{ left: `${heat * 100}%` }} />}
      </div>
      <div className="thermo-labels" aria-hidden="true">
        {order.map((l) => (
          <span key={l}>{labels[l]}</span>
        ))}
      </div>
    </div>
  );
}

function GuessList({
  title,
  guesses,
  lang,
  labels,
  photoLabel,
}: {
  photoLabel: string;
  title: string;
  guesses: Guess[];
  lang: Lang;
  labels: Record<Label, string>;
}) {
  return (
    <section className="guesses">
      <h2>{title}</h2>
      <ol>
        {guesses.map((g, i) => (
          <li key={i}>
            <span className={`dot dot-${g.label}`} aria-hidden="true" />
            <span className="g-text">
              {g.thumb && (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="g-thumb" src={img(g.thumb)} alt="" />
              )}
              {g.kind === "photo" ? photoLabel : g.text}
            </span>
            <span className="g-rank">#{formatNumber(g.rank, lang)}</span>
            <span className="g-label">{labels[g.label]}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

// Le Chonk's portrait. Drop the official asset at web/public/lechonk.png;
// until then a plain orange block stands in.
function Chonk({ thinking = false }: { thinking?: boolean }) {
  const [hasArt, setHasArt] = useState(false);
  useEffect(() => {
    const probe = new window.Image();
    probe.onload = () => setHasArt(true);
    probe.src = "/lechonk.png";
  }, []);
  return (
    <div className={`chonk ${thinking ? "thinking" : ""}`} aria-hidden="true">
      {hasArt ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src="/lechonk.png" alt="" />
      ) : (
        <span className="chonk-block">
          <i />
          <i />
        </span>
      )}
    </div>
  );
}
