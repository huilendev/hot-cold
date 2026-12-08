import styles from "./GameTitle.module.css";

export default function GameTitle({ title }: { title: string }) {
  const [hot, cold] = title.split(" / ");

  return (
    <h1 className={styles.title}>
      {cold ? (
        <>
          <span className={styles.hot}>{hot}</span>{" "}
          <span className={styles.divider}>/</span>{" "}
          <span className={styles.cold}>{cold}</span>
        </>
      ) : title}
    </h1>
  );
}
