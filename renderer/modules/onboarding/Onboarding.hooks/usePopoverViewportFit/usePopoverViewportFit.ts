import { useEffect, useRef } from "react";

const FALLBACK_ATTRIBUTE = "data-viewport-fallback";

function usePopoverViewportFit() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const popover = ref.current;
    if (!popover) return;
    let frame: number | null = null;

    const cancelFrame = () => {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
    };
    const update = () => {
      frame = null;
      if (!popover.matches(":popover-open")) return;
      popover.removeAttribute(FALLBACK_ATTRIBUTE);
      const bounds = popover.getBoundingClientRect();
      // An offscreen anchor can extend CSS's placement area beyond the viewport.
      popover.toggleAttribute(
        FALLBACK_ATTRIBUTE,
        bounds.left < 0 ||
          bounds.top < 0 ||
          bounds.right > window.innerWidth ||
          bounds.bottom > window.innerHeight,
      );
    };
    const schedule = () => {
      if (frame === null && popover.matches(":popover-open")) {
        frame = requestAnimationFrame(update);
      }
    };
    const handleToggle = () => {
      if (popover.matches(":popover-open")) schedule();
      else {
        cancelFrame();
        popover.removeAttribute(FALLBACK_ATTRIBUTE);
      }
    };
    const handleTransitionEnd = (event: TransitionEvent) => {
      if (event.target === popover) schedule();
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(popover);
    popover.addEventListener("toggle", handleToggle);
    popover.addEventListener("transitionend", handleTransitionEnd);
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    schedule();

    return () => {
      cancelFrame();
      observer.disconnect();
      popover.removeEventListener("toggle", handleToggle);
      popover.removeEventListener("transitionend", handleTransitionEnd);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
    };
  }, []);

  return ref;
}

export { usePopoverViewportFit };
