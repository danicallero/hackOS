import { useCallback, useEffect, useRef } from "react";

const HOLD_MS = 250;
const HOLD_SLOP_PX = 10;

interface Hold {
  timer: number;
  x: number;
  y: number;
  tap: () => void;
}

/**
 * H62, H70: picks things up on a time grid. A mouse does it at once; a finger holds first, because
 * a swipe scrolls. `surface` goes on the element that receives the pointer events.
 */
export function usePickUp(dragging: boolean, onCancel: () => void) {
  const hold = useRef<Hold | null>(null);
  const holding = useRef(false);
  const latestCancel = useRef(onCancel);
  useEffect(() => {
    holding.current = dragging;
    latestCancel.current = onCancel;
  });

  const drop = useCallback(() => {
    window.clearTimeout(hold.current?.timer);
    hold.current = null;
  }, []);

  useEffect(() => {
    if (!dragging) return;
    const cancel = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      latestCancel.current();
    };
    window.addEventListener("keydown", cancel, true);
    return () => window.removeEventListener("keydown", cancel, true);
  }, [dragging]);

  const surface = useCallback(
    (element: HTMLElement | null) => {
      if (!element) return;
      // A touch that stops a scroll in progress belongs to the browser, which would cancel the drag.
      const start = (event: TouchEvent) => {
        if (!event.cancelable) drop();
      };
      const keepStill = (event: Event) => {
        if (holding.current && event.cancelable) event.preventDefault();
      };
      // React's touch listeners are passive and could not keep the page still.
      const options = { passive: false };
      element.addEventListener("touchstart", start, options);
      element.addEventListener("touchmove", keepStill, options);
      element.addEventListener("contextmenu", keepStill);
      return () => {
        drop();
        element.removeEventListener("touchstart", start);
        element.removeEventListener("touchmove", keepStill);
        element.removeEventListener("contextmenu", keepStill);
      };
    },
    [drop],
  );

  function press(event: React.PointerEvent, pickUp: () => void, tap: () => void) {
    drop();
    if (event.pointerType !== "touch") {
      pickUp();
      return;
    }
    const timer = window.setTimeout(() => {
      hold.current = null;
      holding.current = true;
      pickUp();
    }, HOLD_MS);
    hold.current = { timer, x: event.clientX, y: event.clientY, tap };
  }

  function move(event: React.PointerEvent) {
    const held = hold.current;
    if (held && Math.hypot(event.clientX - held.x, event.clientY - held.y) > HOLD_SLOP_PX) drop();
  }

  /** Whether the press ended as a tap, before anything was picked up. */
  function release() {
    const held = hold.current;
    drop();
    held?.tap();
    return held !== null;
  }

  return { surface, press, move, release, drop };
}
