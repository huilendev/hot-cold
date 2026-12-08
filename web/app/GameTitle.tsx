import styles from "./GameTitle.module.css";

export default function GameTitle({ title, interactive = false }: {
  title: string;
  interactive?: boolean;
}) {
  const [hot, cold] = title.split(" / ");

  return (
    <h1 className={styles.title}>
      {cold ? (
        <>
          <TitleWord word={hot} tone="hot" interactive={interactive} />{" "}
          <span className={styles.divider}>/</span>{" "}
          <TitleWord word={cold} tone="cold" interactive={interactive} />
        </>
      ) : title}
    </h1>
  );
}

function TitleWord({ word, tone, interactive }: {
  word: string;
  tone: "hot" | "cold";
  interactive: boolean;
}) {
  return (
    <span
      className={interactive ? styles[tone] : undefined}
      data-home-tone={interactive ? tone : undefined}
    >
      {word}
      {interactive && (
        <span className={styles.particles} aria-hidden="true">
          <i /><i /><i /><i /><i />
        </span>
      )}
    </span>
  );
}
