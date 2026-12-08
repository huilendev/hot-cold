"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { api, img } from "@/lib/api";
import { heatFromRank, temperatureStep } from "@/lib/heat";
import { STRINGS } from "@/lib/i18n";
import { MAX_ROUND_GUESSES, MAX_ROUND_HINTS } from "@/lib/types";
import type { GameEvent, GuessResponse, Health, Image, Lang, Mosaic, RevealResponse } from "@/lib/types";
import Button from "./Button";
import buttonStyles from "./button.module.css";
import Home, { GameBackground } from "./Home";
import HowItWorks, { type LoggedGroup } from "./HowItWorks";
import MosaicView from "./MosaicView";
import RoundChat, { type RoundExchange, type RoundMessage } from "./RoundChat";
import roundChatStyles from "./RoundChat.module.css";
import RoundHeader from "./RoundHeader";
import SpeechBubble from "./SpeechBubble";
import Thermometer from "./Thermometer";
import WinConfetti from "./WinConfetti";

type Phase = "start" | "playing" | "over";
type PendingAction = "guess" | "give-up" | "reveal";
type Guess = RevealResponse["guesses"][number] & { step: number };
type Ending = { group: string; exchangeId: number; reason?: "give-up" | "legacy-exhaustion"; closed?: boolean; needsRetry?: boolean };

// Start the request immediately, but give a fast response one readable thinking beat.
async function withThinkingBeat<T>(request: Promise<T>): Promise<T> {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return request;
  const beat = new Promise<void>((resolve) => window.setTimeout(resolve, 550));
  const [result] = await Promise.all([request, beat]);
  return result;
}

function switchView(update: () => void) {
  if (!document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    update();
    return;
  }

  document.startViewTransition(() => flushSync(update));
}

export default function Game() {
  const [lang, setLang] = useState<Lang>("en");
  const [phase, setPhase] = useState<Phase>("start");
  const [starting, setStarting] = useState(false);
  const [roundId, setRoundId] = useState("");
  const [total, setTotal] = useState(0);
  const [maxGuesses, setMaxGuesses] = useState(0);
  const [guesses, setGuesses] = useState<Guess[]>([]);
  const [last, setLast] = useState<GuessResponse | null>(null);
  const [mosaic, setMosaic] = useState<Mosaic | null>(null);
  const [exchanges, setExchanges] = useState<RoundExchange[]>([]);
  const [thinking, setThinking] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [text, setText] = useState("");
  const [hintsLeft, setHintsLeft] = useState(0);
  const [hintCount, setHintCount] = useState(0);
  const [reveal, setReveal] = useState<RevealResponse | null>(null);
  const [ending, setEnding] = useState<Ending | null>(null);
  const [error, setError] = useState("");
  const [homeHelpOpen, setHomeHelpOpen] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [log, setLog] = useState<LoggedGroup[]>([]);

  const t = STRINGS[lang];
  const exchangeId = useRef(0);
  const helpTrigger = useRef<HTMLButtonElement>(null);
  const closeDrawer = useCallback(() => {
    flushSync(() => setDrawer(false));
    helpTrigger.current?.focus({ preventScroll: true });
  }, []);

  function toggleHelp() {
    if (phase === "start") setHomeHelpOpen((open) => !open);
    else setDrawer((open) => !open);
  }

  const [health, setHealth] = useState<Health | null>(null);

  useEffect(() => {
    if (navigator.language?.toLowerCase().startsWith("fr")) setLang("fr");
  }, []);

  // While the backend builds its photo bank (first start in the cloud), show its progress.
  useEffect(() => {
    let stop = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const h = await api.health();
        if (stop) return;
        setHealth(h);
        if (h.ready) return;
      } catch {
        if (stop) return;
        setHealth(null);
      }
      retry = setTimeout(poll, 10000);
    };
    void poll();
    return () => {
      stop = true;
      clearTimeout(retry);
    };
  }, []);
  const preparing = health !== null && !health.ready;

  const playing = phase === "playing" || phase === "over";
  const busy = pendingAction !== null;

  function beginExchange(message: RoundMessage) {
    const id = ++exchangeId.current;
    setExchanges((history) => [...history, { id, lang, messages: [message] }]);
    return id;
  }

  const addMessage = useCallback((id: number, message: RoundMessage) => {
    setExchanges((history) => {
      const active = history.at(-1);
      if (active?.id !== id) return history;
      return [...history.slice(0, -1), { ...active, messages: [...active.messages, message] }];
    });
  }, []);

  // Group each player action with the model events it triggered.
  const logEvents = useCallback((title: string, events: GameEvent[]) => {
    if (!events?.length) return;
    setLog((p) => {
      const lastGroup = p[p.length - 1];
      if (!lastGroup?.setup && lastGroup?.title === title) return [...p.slice(0, -1), { ...lastGroup, events: [...lastGroup.events, ...events] }];
      return [...p, { id: `${Date.now()}-${Math.random()}`, title, events }];
    });
  }, []);

  // A response from a previous round must not update the current dialogue or log.
  const chonkSeq = useRef(0);
  const askChonk = useCallback(
    async (id: string, group: string, hint?: { exchangeId: number; number: number }) => {
      const mine = ++chonkSeq.current;
      if (hint) setThinking(true);
      try {
        const request = api.chonk(id, hint ? "hint" : "end");
        const res = await (hint ? withThinkingBeat(request) : request);
        if (mine !== chonkSeq.current) return;
        if (hint) {
          setHintsLeft((n) => Math.max(0, Math.min(n - 1, res.hints_left ?? n)));
          const line = res.line.trim();
          if (!line) {
            addMessage(hint.exchangeId, { kind: "error", text: t.error });
            return;
          }
          addMessage(hint.exchangeId, { kind: "chonk", text: line, label: t.hintLabel(hint.number) });
          setHintCount(hint.number);
        }
        logEvents(group, res.events);
      } catch {
        if (hint && mine === chonkSeq.current) addMessage(hint.exchangeId, { kind: "error", text: t.error });
      } finally {
        if (hint && mine === chonkSeq.current) setThinking(false);
      }
    },
    [addMessage, logEvents, t],
  );

  async function start() {
    if (starting) return;
    setStarting(true);
    setError("");
    try {
      const r = await api.round(lang);
      const enterRound = () => {
        chonkSeq.current++;
        setRoundId(r.round_id);
        setTotal(r.total);
        setMaxGuesses(Math.min(r.max_guesses, MAX_ROUND_GUESSES));
        setGuesses([]);
        setLast(null);
        setReveal(null);
        setEnding(null);
        setThinking(false);
        setHintCount(0);
        setHintsLeft(Math.min(r.max_hints ?? MAX_ROUND_HINTS, MAX_ROUND_HINTS));
        setText("");
        setHomeHelpOpen(false);
        setDrawer(false);
        setLog(r.events?.length ? [{ id: r.round_id, title: t.turnRound, events: r.events, setup: true }] : []);
        setMosaic(r.mosaic ?? null);
        setExchanges([{ id: ++exchangeId.current, lang, messages: [{ kind: "chonk", text: r.intro }] }]);
        setPhase("playing");
        setStarting(false);
      };

      if (phase === "start") switchView(enterRound);
      else enterRound();
    } catch {
      if (phase === "start") setError(t.error);
      else beginExchange({ kind: "error", text: t.error });
      setStarting(false);
    }
  }

  async function finish(result: Ending) {
    setEnding(result);
    setPendingAction(result.reason === "give-up" && !result.closed ? "give-up" : "reveal");
    try {
      if (result.reason && !result.closed) {
        // Older servers require the round to be closed before they allow a reveal.
        await api.giveUp(roundId);
        setEnding({ ...result, closed: true });
        setPendingAction("reveal");
      }
      const rev = await api.reveal(roundId);
      setReveal(rev);
      setPhase("over");
      setEnding(null);
      addMessage(result.exchangeId, {
        kind: "chonk",
        text: rev.won ? t.revealWon(rev.guesses.length) : result.reason === "give-up" ? t.revealGaveUp : t.revealLost,
        detail: rev.answer ? t.answerWas(rev.answer) : undefined,
        tone: rev.won ? "found" : undefined,
        expression: rev.won ? undefined : "sad",
      });
      // The result is immediate. The optional model turn can arrive in the log afterwards.
      logEvents(result.group, rev.events);
      if (rev.guesses.length > 0 && result.reason !== "legacy-exhaustion") void askChonk(roundId, result.group);
    } catch {
      setEnding((active) => active && { ...active, needsRetry: true });
      addMessage(result.exchangeId, { kind: "error", text: t.error });
    } finally {
      setPendingAction(null);
    }
  }

  async function submitGuess(phrase: string, photo?: Image) {
    const clean = phrase.trim().slice(0, 200);
    if ((!clean && !photo) || busy || thinking || ending !== null || phase !== "playing") return;
    if (!photo && guesses.some((g) => g.kind !== "photo" && g.text.toLowerCase() === clean.toLowerCase())) {
      const id = beginExchange({ kind: "player", text: clean });
      addMessage(id, { kind: "error", text: t.dupe });
      return;
    }
    setPendingAction("guess");
    const shown = photo ? t.photoGuess : clean;
    const id = beginExchange({ kind: "player", text: shown, photo: photo?.thumb });
    if (!photo) setText("");
    try {
      const g = await withThinkingBeat(api.guess(roundId, clean, photo?.id));
      setLast(g);
      if (g.mosaic) setMosaic(g.mosaic);
      const score = { rank: g.rank, label: g.label, step: temperatureStep(g.heat, g.label) };
      setGuesses((p) => [
        ...p,
        photo
          ? { ...score, text: t.photoGuess, kind: "photo", thumb: photo.thumb }
          : { ...score, text: clean, kind: "text" },
      ]);
      logEvents(shown, g.events);
      if (g.over) await finish({ group: shown, exchangeId: id });
      else if (g.guess_number >= maxGuesses) await finish({ group: shown, exchangeId: id, reason: "legacy-exhaustion" });
      else {
        const previous = guesses.at(-1);
        const trend = !previous ? "first" : score.step > previous.step ? "warmer" : score.step < previous.step ? "colder" : "same";
        addMessage(id, {
          kind: "chonk",
          text: t.guessFeedback(score.label, trend, previous?.label !== score.label),
          reading: t.temperatureReading(score.label, score.step),
          tone: score.label,
        });
      }
    } catch {
      addMessage(id, { kind: "error", text: t.error });
      if (!photo) setText(phrase);
    } finally {
      setPendingAction(null);
    }
  }

  async function askHint() {
    if (hintsLeft <= 0 || thinking || busy || ending !== null) return;
    const number = hintCount + 1;
    const group = t.turnHint(number);
    const id = beginExchange({ kind: "player", text: group });
    await askChonk(roundId, group, { exchangeId: id, number });
  }

  async function giveUp() {
    if (busy || thinking || ending !== null) return;
    const id = beginExchange({ kind: "player", text: t.turnGiveUp });
    await finish({ group: t.turnGiveUp, exchangeId: id, reason: "give-up" });
  }

  const recordedGuesses: Guess[] = reveal?.guesses.map((guess, index) => {
    const played = guesses[index];
    const step = played?.rank === guess.rank && played.label === guess.label
      ? played.step
      : temperatureStep(heatFromRank(guess.rank, total), guess.label);
    return { ...guess, step };
  }) ?? guesses;
  const current = recordedGuesses.at(-1);
  const previous = recordedGuesses.at(-2);
  const step = current?.step ?? 0;
  const won = last?.won === true || reveal?.won === true;
  const chatStatus = thinking ? t.thinking : pendingAction === "guess" ? t.guessing
    : pendingAction === "give-up" ? t.endingRound : pendingAction === "reveal" ? t.revealing : undefined;
  const guessCount = reveal?.guesses.length ?? last?.guess_number ?? 0;
  const remaining = Math.max(0, Math.min(maxGuesses - guessCount, last?.guesses_left ?? maxGuesses));
  const canReplay = phase === "over" && reveal !== null;
  const retryEnding = ending?.needsRetry ? ending : null;
  const showTerminal = canReplay || retryEnding !== null;

  return (
    <div className="stage" data-title-screen={phase === "start" || undefined} data-sidebar-open={drawer || undefined} lang={lang} onKeyDown={(event) => {
      if (homeHelpOpen && event.key === "Escape") setHomeHelpOpen(false);
    }}>
      <GameBackground playing={playing} temperature={current?.label} />
      <header className="bar" inert={drawer}>
        <span className="brand">{t.title}</span>
        <nav className="bar-actions">
          <a className={`${buttonStyles.button} ${buttonStyles.tertiary} ${buttonStyles.huggingFace}`} href="https://huggingface.co/mistralai/spaces" target="_blank" rel="noopener noreferrer">
            <span className={buttonStyles.huggingFaceIcon} aria-hidden="true" />
            Hugging Face
          </a>
          <div className={buttonStyles.languageSwitch} role="group" aria-label={t.language}>
            <Button
              variant="tertiary"
              className={buttonStyles.languageSegment}
              lang="en"
              aria-label="English"
              aria-pressed={lang === "en"}
              onClick={() => setLang("en")}
            >
              EN
            </Button>
            <Button
              variant="tertiary"
              className={buttonStyles.languageSegment}
              lang="fr"
              aria-label="Français"
              aria-pressed={lang === "fr"}
              onClick={() => setLang("fr")}
            >
              FR
            </Button>
          </div>
          <Button
            ref={helpTrigger}
            variant="tertiary"
            className={playing ? buttonStyles.helpToggle : "bar-home-help"}
            onClick={toggleHelp}
            aria-expanded={playing ? drawer : homeHelpOpen}
            aria-controls={playing ? "how" : "home-how"}
            aria-haspopup={playing ? "dialog" : undefined}
          >
            {t.howItWorks}
          </Button>
        </nav>
      </header>

      {phase === "start" && (
        <Home
          title={t.title}
          rules={t.rules}
          helpTitle={t.howItWorks}
          helpOpen={homeHelpOpen}
          actions={(
            <>
              <Button
                variant="primary"
                size="large"
                onClick={start}
                disabled={preparing}
                loading={starting}
                loadingLabel={t.starting}
              >
                {t.start}
              </Button>
              <Button
                variant="secondary"
                size="large"
                onClick={toggleHelp}
                aria-expanded={homeHelpOpen}
                aria-controls="home-how"
              >
                {t.howItWorks}
              </Button>
            </>
          )}
        >
          {preparing && health && (
            <p className="note" role="status">
              {health.status.startsWith("Failed") ? t.failed : t.preparing(health.status, Math.round(health.progress * 100))}
            </p>
          )}
          {api.mock && <p className="note">{t.mockNote}</p>}
          {error && <p className="error" role="alert">{error}</p>}
        </Home>
      )}

      {playing && (
        <main className="play" aria-label={t.title} inert={drawer}>
          <RoundHeader
            lang={lang}
            roundId={roundId}
            maxGuesses={maxGuesses}
            remaining={remaining}
            recordedGuesses={recordedGuesses}
          />
          <div className="play-board">
            <Thermometer
              key={`meter-${roundId}`}
              step={step}
              band={current?.label}
              title={t.thermo}
              bandText={current ? t.labels[current.label] : undefined}
              valueText={current ? t.temperatureReading(current.label, step) : undefined}
              previous={previous?.step}
              previousBand={previous?.label}
              previousBandText={previous ? t.labels[previous.label] : undefined}
              previousValueText={previous ? t.temperatureReading(previous.label, previous.step) : undefined}
              celebrating={won}
            />
            <section className="picture" data-won={won || undefined}>
              <MosaicView
                key={roundId}
                mosaic={mosaic}
                photo={phase === "over" && reveal ? img(reveal.target.url) : undefined}
                label={reveal?.answer ? t.answerWas(reveal.answer) : t.mosaicLabel}
              />
              {won && <WinConfetti key={`confetti-${roundId}`} />}
            </section>

            <div className="round-side">
              <RoundChat
                key={roundId}
                exchanges={exchanges}
                lang={lang}
                status={chatStatus}
              />
              <div className="round-actions">
                <form
                  className={roundChatStyles.form}
                  data-obscured={showTerminal || undefined}
                  inert={showTerminal}
                  onSubmit={(event) => {
                    event.preventDefault();
                    void submitGuess(text);
                  }}
                >
                  <label htmlFor="guess" className="sr-only">{t.placeholder}</label>
                  <SpeechBubble className={roundChatStyles.composer}>
                    <input
                      id="guess"
                      className={roundChatStyles.composerInput}
                      value={text}
                      onChange={(event) => setText(event.target.value)}
                      placeholder={t.placeholder}
                      enterKeyHint="send"
                      maxLength={200}
                      autoComplete="off"
                      readOnly={busy}
                    />
                    <div className={roundChatStyles.actions}>
                      <Button
                        variant="danger"
                        onClick={giveUp}
                        aria-label={t.giveUp}
                        tooltip={t.giveUp}
                        disabled={busy || thinking}
                      >
                        <svg className={roundChatStyles.actionIcon} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                          <use href="/chat-icons.svg#give-up" />
                        </svg>
                      </Button>
                      <Button
                        variant="secondary"
                        size="large"
                        onClick={askHint}
                        aria-controls="round-conversation"
                        aria-label={t.hint(hintsLeft)}
                        tooltip={t.hintButton(hintsLeft)}
                        disabled={hintsLeft <= 0 || thinking || busy}
                      >
                        <svg className={roundChatStyles.actionIcon} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                          <use href="/chat-icons.svg#hint" />
                        </svg>
                      </Button>
                      <Button
                        type="submit"
                        variant="primary"
                        aria-label={t.guess}
                        title={t.guess}
                        disabled={busy || thinking || !text.trim()}
                      >
                        <svg className={roundChatStyles.actionIcon} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                          <use href="/chat-icons.svg#send" />
                        </svg>
                      </Button>
                    </div>
                  </SpeechBubble>
                </form>
                {canReplay ? (
                  <Button key="replay" className={roundChatStyles.terminal} variant="primary" onClick={start} loading={starting} loadingLabel={t.starting}>
                    {t.playAgain}
                  </Button>
                ) : retryEnding && (
                  <Button key="reveal" className={roundChatStyles.terminal} variant="primary" onClick={() => void finish(retryEnding)} disabled={busy}>
                    {t.revealPhoto}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </main>
      )}

      {playing && <HowItWorks
        open={drawer}
        onClose={closeDrawer}
        groups={log}
        title={t.activityTitle}
        closeLabel={t.closeActivity}
        empty={t.noEvents}
        you={t.you}
        gameName={t.gameName}
        noModel={t.noModel}
        thoughtFor={t.thoughtFor}
        closest={t.closest}
        photoChoices={phase === "playing" && ending === null && last?.hints.length ? {
          photos: last.hints,
          title: t.yourPhraseFound,
          note: t.pickPhoto,
          label: t.photoGuess,
          onPick: (photo) => {
            closeDrawer();
            void submitGuess("", photo);
          },
          isDisabled: (photo) => busy || thinking || guesses.some((g) => g.thumb === photo.thumb),
        } : undefined}
      />}
    </div>
  );
}
