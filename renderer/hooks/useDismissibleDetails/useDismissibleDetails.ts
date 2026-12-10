import { type FocusEvent, useCallback, useEffect, useRef } from "react";

export function useDismissibleDetails() {
  const ref = useRef<HTMLDetailsElement>(null);
  const close = useCallback((restoreFocus = false) => {
    if (!ref.current?.open) return;
    ref.current.open = false;
    if (restoreFocus) ref.current.querySelector("summary")?.focus();
  }, []);
  useEffect(() => {
    const handleOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !ref.current?.contains(event.target))
        close();
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") close(true);
    };
    document.addEventListener("pointerdown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("pointerdown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [close]);
  const onBlur = (event: FocusEvent<HTMLDetailsElement>) => {
    if (
      !(event.relatedTarget instanceof Node) ||
      !event.currentTarget.contains(event.relatedTarget)
    )
      close();
  };
  return { ref, close, onBlur };
}
