"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { api, img } from "@/lib/api";
import { heatFromRank, temperatureStep } from "@/lib/heat";
import { STRINGS } from "@/lib/i18n";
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
type Ending = { group: string; exchangeId: number; gaveUp?: boolean };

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
  const [maxGuesses, setMaxGuesses] = useState(8);
  const [guesses, setGuesses] = useState<Guess[]>([]);
  const [last, setLast] = useState<GuessResponse | null>(null);
  const [mosaic, setMosaic] = useState<Mosaic | null>(null);
  const [exchanges, setExchanges] = useState<RoundExchange[]>([]);
  const [thinking, setThinking] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [text, setText] = useState("");
  const [hintsLeft, setHintsLeft] = useState(3);
  const [hintCount, setHintCount] = useState(0);
  const [reveal, setReveal] = useState<RevealResponse | null>(null);
  const [ending, setEnding] = useState<Ending | null>(null);
  const [error, setError] = useState("");
  const [homeHelpOpen, setHomeHelpOpen] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [log, setLog] = useState<LoggedGroup[]>([]);

  const t = STRINGS[lang];
  const exchangeId = useRef(0);
  const header = useRef<HTMLElement>(null);
  const closeDrawer = useCallback(() => setDrawer(false), []);

  function toggleHelp() {
    if (phase === "start") setHomeHelpOpen((open) => !open);
    else setDrawer((open) => !open);
  }

  useLayoutEffect(() => {
    const bar = header.current;
    if (!drawer || !bar) return;
    const measure = () => bar.style.setProperty("--help-header-height", `${bar.offsetHeight}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [drawer]);

  useEffect(() => {
    if (!drawer) return;
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Element && !event.target.closest('#how, [aria-controls="how"]')) {
        setDrawer(false);
      }
    }
    document.addEventListener("pointerdown", dismissOutside, true);
    return () => document.removeEventListener("pointerdown", dismissOutside, true);
  }, [drawer]);

  const [health, setHealth] = useState<Health | null>(null);

  useEffect(() => {
    if (navigator.language?.toLowerCase().startsWith("fr")) setLang("fr");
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
  const preparingPhotoBank = preparing && !health.status.startsWith("Failed");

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

  // The How it works panel reads like a chat: each player action, then every model turn it triggered, oldest first.
  const logEvents = useCallback((title: string, events: GameEvent[]) => {
    if (!events?.length) return;
    setLog((p) => {
      const lastGroup = p[p.length - 1];
      if (lastGroup?.title === title) return [...p.slice(0, -1), { ...lastGroup, events: [...lastGroup.events, ...events] }];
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
          const line = res.line.trim();
          if (!line) {
            addMessage(hint.exchangeId, { kind: "error", text: t.error });
            return;
          }
          addMessage(hint.exchangeId, { kind: "chonk", text: line, label: t.hintLabel(hint.number) });
          setHintCount(hint.number);
          if (typeof res.hints_left === "number") setHintsLeft(res.hints_left);
          else setHintsLeft((n) => n - 1);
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
        setMaxGuesses(r.max_guesses);
        setGuesses([]);
        setLast(null);
        setReveal(null);
        setEnding(null);
        setThinking(false);
        setHintCount(0);
        setHintsLeft(r.max_hints ?? 3);
        setText("");
        setHomeHelpOpen(false);
        setDrawer(false);
        setLog([]);
        setMosaic(r.mosaic ?? null);
        setExchanges([{ id: ++exchangeId.current, lang, messages: [{ kind: "chonk", text: r.intro }] }]);
        setPhase("playing");
        setStarting(false);
        logEvents(t.turnRound, r.events);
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
    setPendingAction("reveal");
    try {
      const rev = await api.reveal(roundId);
      setReveal(rev);
      setPhase("over");
      setEnding(null);
      addMessage(result.exchangeId, {
        kind: "chonk",
        text: rev.won ? t.revealWon(rev.guesses.length) : result.gaveUp ? t.revealGaveUp : t.revealLost,
        detail: rev.answer ? t.answerWas(rev.answer) : undefined,
        tone: rev.won ? "found" : undefined,
      });
      // The result is immediate. The optional model turn can arrive in the log afterwards.
      logEvents(result.group, rev.events);
      void askChonk(roundId, result.group);
    } catch {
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
      const previous = guesses.at(-1);
      const trend = !previous ? "first" : score.step > previous.step ? "warmer" : score.step < previous.step ? "colder" : "same";
      addMessage(id, {
        kind: "chonk",
        text: t.guessFeedback(score.label, trend, previous?.label !== score.label),
        reading: t.temperatureReading(score.label, score.step),
        tone: score.label,
      });
      setGuesses((p) => [
        ...p,
        photo
          ? { ...score, text: t.photoGuess, kind: "photo", thumb: photo.thumb }
          : { ...score, text: clean, kind: "text" },
      ]);
      logEvents(shown, g.events);
      if (g.over) await finish({ group: shown, exchangeId: id });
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
    setPendingAction("give-up");
    const id = beginExchange({ kind: "player", text: t.turnGiveUp });
    try {
      await api.giveUp(roundId);
      await finish({ group: t.turnGiveUp, exchangeId: id, gaveUp: true });
    } catch {
      addMessage(id, { kind: "error", text: t.error });
    } finally {
      setPendingAction(null);
    }
  }

  const recordedGuesses: Guess[] = reveal?.guesses.map((guess, index) => {
    const played = guesses[index];
    const step = played?.rank === guess.rank && played.label === guess.label
      ? played.step
      : temperatureStep(heatFromRank(guess.rank, total), guess.label);
    return { ...guess, step };
  }) ?? guesses;
  const current = recordedGuesses.at(-1);
  const step = current?.step ?? 0;
  const won = last?.won === true || reveal?.won === true;
  const best = recordedGuesses.reduce((high, guess) => Math.max(high, guess.step), 0);
  const chatStatus = thinking ? t.thinking : pendingAction === "guess" ? t.guessing
    : pendingAction === "give-up" ? t.endingRound : pendingAction === "reveal" ? t.revealing : undefined;
  const remaining = Math.max(0, Math.min(maxGuesses, reveal
    ? maxGuesses - reveal.guesses.length
    : last?.guesses_left ?? maxGuesses));

  return (
    <div className="stage" data-title-screen={phase === "start" || undefined} lang={lang} onKeyDown={(event) => {
      if (homeHelpOpen && event.key === "Escape") setHomeHelpOpen(false);
    }}>
      <GameBackground playing={playing} temperature={current?.label} />
      <header ref={header} className="bar">
        <span className="brand">{t.title}</span>
        <nav className="bar-actions">
          <a className={`${buttonStyles.button} ${buttonStyles.tertiary}`} href="https://huggingface.co/mistralai/spaces" target="_blank" rel="noopener noreferrer">
            Hugging Face
          </a>
          <Button variant="tertiary" onClick={() => setLang(lang === "en" ? "fr" : "en")} lang={lang === "en" ? "fr" : "en"}>
            {t.lang}
          </Button>
          <Button
            variant="tertiary"
            className={playing ? buttonStyles.helpToggle : undefined}
            onClick={toggleHelp}
            aria-expanded={playing ? drawer : homeHelpOpen}
            aria-controls={playing ? "how" : "home-how"}
          >
            {t.howItWorks}
          </Button>
        </nav>
        {playing && <HowItWorks
          open={drawer}
          onClose={closeDrawer}
          groups={log}
          rules={t.roundRules}
          activityTitle={t.activityTitle}
          title={t.howItWorks}
          closeLabel={t.close}
          intro={t.howIntro}
          empty={t.noEvents}
          mockNote={api.mock ? t.mockNote : ""}
          you={t.you}
          gameName={t.gameName}
          noModel={t.noModel}
          thoughtFor={t.thoughtFor}
          closest={t.closest}
          photoChoices={phase === "playing" && ending === null && last?.hints.length ? {
            photos: last.hints,
            title: t.yourPhraseFound,
            note: `${t.hintsNote} ${t.pickPhoto}`,
            label: t.photoGuess,
            onPick: (photo) => {
              closeDrawer();
              void submitGuess("", photo);
            },
            isDisabled: (photo) => busy || thinking || guesses.some((g) => g.thumb === photo.thumb),
          } : undefined}
        />}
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
                loading={starting || preparingPhotoBank}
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
        <main className="play" aria-label={t.title}>
          <RoundHeader
            lang={lang}
            roundId={roundId}
            maxGuesses={maxGuesses}
            remaining={remaining}
            recordedGuesses={recordedGuesses}
          />
          <div className="play-board">
            <div className="round-side">
              <RoundChat
                key={roundId}
                exchanges={exchanges}
                lang={lang}
                status={chatStatus}
              />
              <div className="round-actions">
                {phase === "over" && reveal ? (
                  <Button key="replay" className={roundChatStyles.terminal} variant="primary" onClick={start} loading={starting} loadingLabel={t.starting}>
                    {t.playAgain}
                  </Button>
                ) : ending !== null ? (
                  <Button key="reveal" className={roundChatStyles.terminal} variant="primary" onClick={() => void finish(ending)} disabled={busy}>
                    {t.revealPhoto}
                  </Button>
                ) : (
                  <form
                    className={roundChatStyles.form}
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
                    </SpeechBubble>
                    <div className={roundChatStyles.actions}>
                      <Button
                        type="submit"
                        variant="primary"
                        disabled={busy || thinking || !text.trim()}
                      >
                        {t.guess}
                      </Button>
                      <Button
                        variant="secondary"
                        size="large"
                        onClick={askHint}
                        aria-controls="round-conversation"
                        aria-label={t.hint(hintsLeft)}
                        disabled={hintsLeft <= 0 || thinking || busy}
                      >
                        {t.hintButton(hintsLeft)}
                      </Button>
                      <Button
                        variant="danger"
                        onClick={giveUp}
                        disabled={busy || thinking || guesses.length === 0}
                      >
                        {t.giveUp}
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            </div>

            <section className="picture" data-won={won || undefined}>
              <MosaicView
                key={roundId}
                mosaic={mosaic}
                photo={phase === "over" && reveal ? img(reveal.target.url) : undefined}
                label={reveal?.answer ? t.answerWas(reveal.answer) : t.mosaicLabel}
              />
              {won && <WinConfetti key={`confetti-${roundId}`} />}
            </section>

            <Thermometer
              key={`meter-${roundId}`}
              step={step}
              best={best}
              title={t.thermo}
              bandText={current ? t.labels[current.label] : undefined}
              valueText={current ? t.temperatureReading(current.label, step) : undefined}
              bestText={t.bestTemperature(best)}
              celebrating={won}
            />
          </div>
        </main>
      )}


    </div>
  );
}
