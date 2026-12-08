import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { img } from "@/lib/api";
import { STRINGS } from "@/lib/i18n";
import type { Label, Lang } from "@/lib/types";
import Chonk from "./Chonk";
import SpeechBubble from "./SpeechBubble";
import { useScrollFade } from "./useScrollFade";
import styles from "./RoundChat.module.css";

export type RoundMessage =
  | { kind: "player"; text: string; photo?: string }
  | { kind: "chonk"; text: string; tone?: Label; expression?: "sad"; label?: string; detail?: string; reading?: string }
  | { kind: "error"; text: string };

type ChatRow = { key: string; lang: Lang; message?: RoundMessage };
export type RoundExchange = { id: number; lang: Lang; messages: RoundMessage[] };

function MessageBubble({ message, lang }: {
  message?: RoundMessage;
  lang: Lang;
}) {
  const player = message?.kind === "player" ? message : undefined;
  const chonk = message?.kind === "chonk" ? message : undefined;
  const className = message?.kind === "error" ? `${styles.message} ${styles.error}` : styles.message;

  return (
    <>
      <div className={styles.speaker} data-temperature={chonk?.tone}>
        {player ? STRINGS[lang].you : "Le Chonk"}
        {chonk?.label && <span className={styles.hintLabel}>{chonk.label}</span>}
      </div>
      <SpeechBubble className={className} tail={player ? "end" : "start"} tone={chonk?.tone}>
        {message ? (
          <div className={styles.words}>
            <p className={styles.line}>
              {player?.photo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img className={styles.thumb} src={img(player.photo)} alt="" loading="lazy" />
              )}
              {message.text}
            </p>
            {chonk?.detail && <p className={styles.line}>{chonk.detail}</p>}
            {chonk?.reading && <span className="sr-only">{chonk.reading}</span>}
          </div>
        ) : (
          <span className={styles.thinking} aria-hidden="true">
            <span /><span /><span />
          </span>
        )}
      </SpeechBubble>
    </>
  );
}

export default function RoundChat({ exchanges, lang, status }: {
  exchanges: RoundExchange[];
  lang: Lang;
  status?: string;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  useScrollFade(viewport, transcript);
  const following = useRef(true);
  const lastScroll = useRef(0);
  const lastTurn = useRef<number | undefined>(undefined);
  const exchange = exchanges.at(-1);
  const [readyTurn, setReadyTurn] = useState<number>();
  const player = exchange?.messages.find((item) => item.kind === "player");
  const playerTurn = player ? exchange?.id : undefined;

  // Even local validation can settle in the same React commit as the send.
  useEffect(() => {
    if (playerTurn === undefined) return;
    const timer = window.setTimeout(() => setReadyTurn(playerTurn), 350);
    return () => window.clearTimeout(timer);
  }, [playerTurn]);

  const rows: ChatRow[] = exchanges.flatMap((turn) => turn.messages.flatMap((message, index) => {
    if (turn.id === playerTurn && readyTurn !== playerTurn && message.kind !== "player") return [];
    return [{ key: `${turn.id}-${index}`, lang: turn.lang, message }];
  }));
  const latest = rows.at(-1);
  const message = latest?.message;
  // The pending speaker and the eventual reply share a row, including on reveal retries.
  if (exchange && player && (status || (readyTurn !== playerTurn && exchange.messages.length > 1))) {
    const nextIndex = readyTurn === playerTurn ? exchange.messages.length : 1;
    rows.push({ key: `${exchange.id}-${nextIndex}`, lang: exchange.lang });
  }
  const lastRow = rows.at(-1);
  const isWriting = Boolean(lastRow && !lastRow.message);
  const announcement = message?.kind === "chonk"
    ? ["Le Chonk", message.label, message.text, message.detail, message.reading].filter(Boolean).join(". ")
    : undefined;

  useLayoutEffect(() => {
    const pane = viewport.current;
    if (!pane) return;
    if (playerTurn !== lastTurn.current) following.current = true;
    lastTurn.current = playerTurn;

    const bottom = pane.scrollHeight - pane.clientHeight;
    if (!following.current || bottom <= pane.scrollTop + 1) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    pane.scrollTo({ top: bottom, behavior: reduce ? "instant" : "smooth" });
  }, [lastRow?.key, isWriting, playerTurn]);

  const title = lang === "fr" ? "Conversation de la partie" : "Round conversation";
  return (
    <section id="round-conversation" className={`round-chat ${styles.chat}`} aria-label={title}>
      <div
        ref={viewport}
        className={styles.viewport}
        tabIndex={0}
        role="region"
        aria-label={title}
        onScroll={(event) => {
          const pane = event.currentTarget;
          if (pane.scrollHeight - pane.clientHeight - pane.scrollTop < 8) following.current = true;
          else if (pane.scrollTop < lastScroll.current) following.current = false;
          lastScroll.current = pane.scrollTop;
        }}
      >
        <div ref={transcript} className={styles.transcript}>
          {rows.map(({ key, lang: rowLang, message }) => {
            const chonk = message?.kind === "chonk" ? message : undefined;
            const tone = chonk?.tone;
            const expression = chonk?.expression ?? (tone === "freezing" || tone === "cold" ? "cold" : tone ? "hot" : "neutral");
            return (
              <div key={key} data-earlier={(message && key !== latest?.key) || undefined} lang={rowLang} className={message?.kind === "player" ? styles.player : styles.reply}>
                {message?.kind !== "player" && (
                  <div className={styles.mascot} aria-hidden="true">
                    <Chonk expression={expression} />
                  </div>
                )}
                <MessageBubble message={message} lang={rowLang} />
              </div>
            );
          })}
        </div>
      </div>
      <div className="sr-only" role="status" aria-atomic="true">
        {announcement ? <span key={latest?.key} lang={latest?.lang}>{announcement}</span> : status}
      </div>
      <div className="sr-only" role="alert" aria-atomic="true">
        {message?.kind === "error" && <span key={latest?.key} lang={latest?.lang}>{message.text}</span>}
      </div>
    </section>
  );
}
