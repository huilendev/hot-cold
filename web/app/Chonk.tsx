import styles from "./Chonk.module.css";

type ChonkProps = {
  size?: "hero" | "avatar";
  expression?: "neutral" | "hot" | "cold" | "sad";
};

export default function Chonk({ size = "avatar", expression = "neutral" }: ChonkProps) {
  return (
    <span
      className={`${styles.chonk} ${styles[size]}`}
      data-expression={size === "avatar" ? expression : undefined}
      aria-hidden="true"
    >
      <span className={styles.sprite}>
        <span className={styles.neutral} />
        <span className={styles.hot} />
        <span className={styles.cold} />
        {size === "avatar" && <span className={styles.sad} />}
      </span>
    </span>
  );
}
