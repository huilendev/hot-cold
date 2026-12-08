import type { ComponentPropsWithRef } from "react";
import styles from "./button.module.css";

type ButtonProps = ComponentPropsWithRef<"button"> & {
  variant?: "primary" | "secondary" | "tertiary" | "success" | "danger" | "photo";
  size?: "default" | "large";
  loading?: boolean;
  loadingLabel?: string;
  tooltip?: string;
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
  title,
  tooltip,
  ...props
}: ButtonProps) {
  const classes = [styles.button, styles[variant], size === "large" && styles.large, loading && styles.loading, className];

  const button = (
    <button
      {...props}
      className={classes.filter(Boolean).join(" ")}
      type={type}
      title={tooltip ? undefined : title}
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

  if (!tooltip) return button;

  return (
    <span className={styles.tooltipTarget}>
      {button}
      <span className={styles.tooltip} aria-hidden="true">
        <span>{tooltip}</span>
      </span>
    </span>
  );
}
