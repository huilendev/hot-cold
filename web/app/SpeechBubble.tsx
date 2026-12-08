import type { ReactNode } from "react";
import type { Label } from "@/lib/types";
import styles from "./SpeechBubble.module.css";

export default function SpeechBubble({ children, className, tail = "start", tone }: {
  children: ReactNode;
  className: string;
  tail?: "start" | "end";
  tone?: Label;
}) {
  return (
    <div className={`${styles.bubble} ${className}`} data-tail={tail} data-temperature={tone}>
      {children}
    </div>
  );
}
