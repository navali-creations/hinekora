import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePopoverViewportFit } from "./usePopoverViewportFit";

function TestPopover() {
  const ref = usePopoverViewportFit();
  return <div ref={ref} />;
}

let root: Root;
let container: HTMLDivElement;
let popover: HTMLDivElement;
let open: boolean;
let bounds: DOMRect;
let nextFrame: number;
let frames: Map<number, FrameRequestCallback>;
const disconnect = vi.fn();
const observe = vi.fn();

function flushFrames() {
  const pending = [...frames.values()];
  frames.clear();
  for (const callback of pending) callback(0);
}

describe("usePopoverViewportFit", () => {
  beforeEach(async () => {
    open = false;
    bounds = new DOMRect(20, 20, 400, 200);
    nextFrame = 0;
    frames = new Map();
    const matches = Element.prototype.matches;
    vi.spyOn(Element.prototype, "matches").mockImplementation(function (
      this: Element,
      selector,
    ) {
      return selector === ":popover-open" ? open : matches.call(this, selector);
    });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      () => bounds,
    );
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe = observe;
        disconnect = disconnect;
      },
    );
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      const id = ++nextFrame;
      frames.set(id, callback);
      return id;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
    container = document.createElement("div");
    root = createRoot(container);
    await act(async () => {
      root.render(<TestPopover />);
    });
    popover = container.firstElementChild as HTMLDivElement;
  });

  afterEach(() => {
    act(() => root.unmount());
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("keeps native placement when it fits and coalesces layout events into one frame", () => {
    open = true;
    popover.dispatchEvent(new Event("toggle"));
    window.dispatchEvent(new Event("resize"));
    window.dispatchEvent(new Event("scroll"));
    expect(frames.size).toBe(1);
    flushFrames();
    expect(popover.hasAttribute("data-viewport-fallback")).toBe(false);
    expect(popover.getBoundingClientRect).toHaveBeenCalledOnce();
  });

  it("centers clipped hints and restores anchored placement when space returns", () => {
    open = true;
    bounds = new DOMRect(20, window.innerHeight - 20, 400, 200);
    popover.dispatchEvent(new Event("toggle"));
    flushFrames();
    expect(popover.hasAttribute("data-viewport-fallback")).toBe(true);
    bounds = new DOMRect(20, 20, 400, 200);
    window.dispatchEvent(new Event("resize"));
    flushFrames();
    expect(popover.hasAttribute("data-viewport-fallback")).toBe(false);
  });

  it("rechecks the final opening position without reacting to child transitions", () => {
    open = true;
    popover.dispatchEvent(new Event("toggle"));
    flushFrames();
    expect(popover.hasAttribute("data-viewport-fallback")).toBe(false);
    bounds = new DOMRect(20, window.innerHeight - 20, 400, 200);
    const child = document.createElement("button");
    popover.append(child);
    child.dispatchEvent(new Event("transitionend", { bubbles: true }));
    expect(frames.size).toBe(0);
    popover.dispatchEvent(new Event("transitionend"));
    flushFrames();
    expect(popover.hasAttribute("data-viewport-fallback")).toBe(true);
  });

  it("cancels pending work on close and disconnects listeners on unmount", () => {
    open = true;
    popover.dispatchEvent(new Event("toggle"));
    expect(frames.size).toBe(1);
    open = false;
    popover.dispatchEvent(new Event("toggle"));
    expect(frames.size).toBe(0);
    open = true;
    window.dispatchEvent(new Event("resize"));
    expect(frames.size).toBe(1);
    act(() => root.unmount());
    expect(frames.size).toBe(0);
    expect(disconnect).toHaveBeenCalledOnce();
    window.dispatchEvent(new Event("resize"));
    window.dispatchEvent(new Event("scroll"));
    expect(frames.size).toBe(0);
    root = createRoot(container);
  });
});
