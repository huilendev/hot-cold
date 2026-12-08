import type { ComponentPropsWithRef } from "react";
import styles from "./button.module.css";

type ButtonProps = ComponentPropsWithRef<"button"> & {
  variant?: "primary" | "secondary" | "tertiary" | "success" | "danger" | "photo";
  size?: "default" | "large";
  loading?: boolean;
  loadingLabel?: string;
};

export default function Button({
  children,
  className,
  disabled,
  loading = false,
  loadingLabel,
  variant = "secondary",
  size = "default",
  type = "button",
  ...props
}: ButtonProps) {
  const classes = [styles.button, styles[variant], size === "large" && styles.large, loading && styles.loading, className];

  return (
    <button
      {...props}
      className={classes.filter(Boolean).join(" ")}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || props["aria-busy"]}
      aria-label={loading && loadingLabel ? loadingLabel : props["aria-label"]}
    >
      <span className={styles.content}>{children}</span>
      {loading && (
        <span className={styles.loader} aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
      )}
    </button>
  );
}
