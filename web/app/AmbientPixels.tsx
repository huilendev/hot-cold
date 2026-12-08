import styles from "./AmbientPixels.module.css";

export default function AmbientPixels() {
  return (
    <div aria-hidden="true" className={styles.layer}>
      <div className={styles.field}>
        {Array.from({ length: 10 }, (_, index) => (
          <span key={index} className={styles.pixel} />
        ))}
      </div>
    </div>
  );
}
