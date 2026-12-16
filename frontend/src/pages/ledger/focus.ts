import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

/** Scroll an element into view (instantly when the user prefers reduced motion). */
export function revealElement(el: Element | null | undefined) {
  el?.scrollIntoView({
    behavior: prefersReducedMotion() ? "auto" : "smooth",
    block: "start",
  });
}

/**
 * One-shot URL intents such as `?new=transfer` or `?import=1`: when the
 * search param `key` equals `value`, run `onIntent` once the target exists,
 * then drop the param (replace navigation) so the same link works again.
 */
export function useUrlIntent(
  key: string,
  value: string,
  onIntent: () => boolean,
) {
  const [params, setParams] = useSearchParams();
  const active = params.get(key) === value;
  useEffect(() => {
    if (!active) return;
    // onIntent returns false while its target isn't rendered yet.
    const frame = requestAnimationFrame(() => {
      if (!onIntent()) return;
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete(key);
          return next;
        },
        { replace: true },
      );
    });
    return () => cancelAnimationFrame(frame);
  });
  return active;
}
