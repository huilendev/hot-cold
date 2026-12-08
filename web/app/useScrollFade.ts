import { useLayoutEffect, type RefObject } from "react";

export function useScrollFade(
  viewport: RefObject<HTMLDivElement | null>,
  transcript: RefObject<HTMLDivElement | null>,
) {
  useLayoutEffect(() => {
    const pane = viewport.current;
    const content = transcript.current;
    if (!pane || !content) return;

    const updateEdges = () => {
      const { clientHeight, scrollHeight, scrollTop } = pane;
      const scrollBottom = scrollHeight - clientHeight;
      // Scroll offsets can be fractional while scroll heights are rounded.
      const overflowing = scrollBottom > 1;
      pane.toggleAttribute("data-scroll-above", overflowing && scrollTop > 1);
      pane.toggleAttribute("data-scroll-below", overflowing && scrollBottom - scrollTop > 1);
    };

    updateEdges();
    const observer = new ResizeObserver(updateEdges);
    observer.observe(pane);
    observer.observe(content);
    pane.addEventListener("scroll", updateEdges, { passive: true });

    return () => {
      observer.disconnect();
      pane.removeEventListener("scroll", updateEdges);
    };
  }, [viewport, transcript]);
}
