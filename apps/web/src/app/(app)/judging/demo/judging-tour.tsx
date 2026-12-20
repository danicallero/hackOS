"use client";

// The guided tour of the judging demo (H29-H39): a popover that points at the
// real controls and follows what the person does with them.

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { useLocale } from "@/lib/i18n";
import { judgingAnchorSelector } from "../judging-anchors";
import type { JudgingDemoEngine, JudgingDemoSnapshot } from "./engine";
import { resolveTourStep, TOUR_STEPS, type TourStep } from "./tour-steps";

/** From this width the workspace fits the screen and the popover sits by the control. */
const WIDE_QUERY = "(min-width: 1280px)";

function selectors(step: TourStep, snapshot: JudgingDemoSnapshot): string {
  const team = step.team === "called" ? snapshot.calledIds[0] : snapshot.activeId;
  const entryId = step.team ? (team ?? undefined) : undefined;
  // `|` separates alternatives in order; only the first anchor is a team's own.
  return step.anchors
    .map((anchor, index) => judgingAnchorSelector(anchor, index === 0 ? entryId : undefined))
    .join("|");
}

function isOnScreen(element: HTMLElement): boolean {
  const { width, height } = element.getBoundingClientRect();
  return width > 0 && height > 0 && !element.closest(".pointer-events-none.opacity-0");
}

function findTarget(candidates: string): HTMLElement | null {
  for (const selector of candidates.split("|")) {
    const found = [...document.querySelectorAll<HTMLElement>(selector)].find(isOnScreen);
    if (found) return found;
  }
  return null;
}

/** The element a step points at, followed as the workspace re-renders. */
function useTourTarget(candidates: string): HTMLElement | null {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    let frame = 0;
    const look = () => {
      frame = 0;
      setTarget(findTarget(candidates));
    };
    const schedule = () => {
      frame ||= requestAnimationFrame(look);
    };
    look();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["class"],
      childList: true,
      subtree: true,
    });
    window.addEventListener("resize", schedule);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
    };
  }, [candidates]);
  return target;
}

/** Regions without a surface of their own, outlined further out. */
const REGIONS = new Set(["waiting-room", "queue", "criteria"]);
/** How long the ring and the popover glide to the next step's control. */
const GLIDE_MS = 600;

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Ancestors that cut off what overflows them, so the ring is cut off the same way. */
function clippingAncestors(element: HTMLElement): HTMLElement[] {
  const found: HTMLElement[] = [];
  for (
    let node = element.parentElement;
    node && node !== document.body;
    node = node.parentElement
  ) {
    const { overflowX, overflowY } = getComputedStyle(node);
    if (overflowX !== "visible" || overflowY !== "visible") found.push(node);
  }
  return found;
}

/**
 * One ring around the control the tour is on. When the step changes it glides
 * to the next control, and the popover with it, while the page scrolls there.
 */
function TourRing({
  step,
  target,
  gliding,
  onSettled,
}: {
  /** Two steps can share a control, and each one's glide has to end. */
  step: string;
  target: HTMLElement | null;
  gliding: boolean;
  /** The glide to this control is over. */
  onSettled: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new step restarts the timer
  useEffect(() => {
    const ring = ref.current;
    const settle = window.setTimeout(onSettled, GLIDE_MS);
    if (!ring || !target) {
      if (ring) ring.style.opacity = "0";
      return () => window.clearTimeout(settle);
    }
    const region = REGIONS.has(target.getAttribute("data-judging-anchor") ?? "");
    const offset = region ? 6 : 2;
    const radius = region
      ? "var(--radius-md)"
      : `calc(${getComputedStyle(target).borderTopLeftRadius} + ${offset}px)`;
    const clips = clippingAncestors(target);

    let frame = 0;
    const follow = () => {
      const rect = target.getBoundingClientRect();
      let [top, left, bottom, right] = [0, 0, window.innerHeight, window.innerWidth];
      for (const clip of clips) {
        const box = clip.getBoundingClientRect();
        top = Math.max(top, box.top);
        left = Math.max(left, box.left);
        bottom = Math.min(bottom, box.bottom);
        right = Math.min(right, box.right);
      }
      const x = rect.left - offset;
      const y = rect.top - offset;
      const width = rect.width + offset * 2;
      const height = rect.height + offset * 2;
      // Cut where the control is cut, with room for the ring itself.
      const room = offset + 2;
      ring.style.transform = `translate(${x}px, ${y}px)`;
      ring.style.width = `${width}px`;
      ring.style.height = `${height}px`;
      ring.style.borderRadius = radius;
      ring.style.clipPath = `inset(${Math.max(0, top - room - y)}px ${Math.max(0, x + width - right - room)}px ${Math.max(0, y + height - bottom - room)}px ${Math.max(0, left - room - x)}px)`;
      ring.style.opacity = rect.bottom > top && rect.top < bottom ? "1" : "0";
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => {
      window.clearTimeout(settle);
      cancelAnimationFrame(frame);
    };
  }, [step, target, onSettled]);

  return createPortal(
    <div
      ref={ref}
      aria-hidden="true"
      data-judging-tour-ring=""
      data-gliding={gliding || undefined}
      className="border-ring pointer-events-none fixed top-0 left-0 z-40 border-2 opacity-0 motion-safe:data-gliding:transition-[transform,width,height,border-radius] motion-safe:data-gliding:duration-(--motion-base) motion-safe:data-gliding:ease-(--ease-out)"
    />,
    document.body,
  );
}

function useIsWide(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(WIDE_QUERY);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(WIDE_QUERY).matches,
    () => false,
  );
}

/** Narrow screens: above the bottom edge, clear of the toasts at the top. */
const SCREEN_BOTTOM = {
  getBoundingClientRect: () => new DOMRect(window.innerWidth / 2, window.innerHeight, 0, 0),
};

export function JudgingTour({
  engine,
  onClose,
}: {
  engine: JudgingDemoEngine;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const snapshot = useSyncExternalStore(engine.subscribe, engine.getSnapshot, engine.getSnapshot);
  const [index, setIndex] = useState(0);
  const resolved = resolveTourStep(index, snapshot);
  if (resolved !== index) setIndex(resolved);
  const step = TOUR_STEPS[resolved] ?? TOUR_STEPS[0]!;
  const isLast = resolved === TOUR_STEPS.length - 1;

  const target = useTourTarget(selectors(step, snapshot));
  const wide = useIsWide();
  // On from the step's change, before its control is found, so the first move glides too.
  const [gliding, setGliding] = useState(false);
  const [glidingTo, setGlidingTo] = useState(step.id);
  const stopGliding = useCallback(() => setGliding(false), []);
  if (glidingTo !== step.id) {
    setGlidingTo(step.id);
    setGliding(true);
  }
  useEffect(() => {
    target?.scrollIntoView({
      block: wide ? "nearest" : "center",
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  }, [target, wide]);
  const anchorRef = useMemo(
    () => ({ current: wide && target ? target : SCREEN_BOTTOM }),
    [target, wide],
  );

  const titleId = useId();
  return (
    // Not modal: the steps are done on the page itself.
    <Popover open onOpenChange={(open) => !open && onClose()}>
      <PopoverAnchor virtualRef={anchorRef} />
      <TourRing step={step.id} target={target} gliding={gliding} onSettled={stopGliding} />
      {/* Room to scroll the last controls of the page above the popover. */}
      <div aria-hidden="true" className="h-56 shrink-0 xl:hidden" />
      <PopoverContent
        data-judging-tour={step.id}
        data-gliding={gliding || undefined}
        aria-labelledby={titleId}
        side={wide && target ? step.side : "top"}
        align="center"
        sideOffset={12}
        collisionPadding={16}
        className="w-80 max-w-[calc(100vw-2rem)] space-y-3"
        onOpenAutoFocus={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <div aria-live="polite" className="space-y-1">
          <h2 id={titleId} className="type-subheading">
            {t(step.title)}
          </h2>
          <p className="text-sm text-pretty">{t(step.body)}</p>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-muted-foreground text-xs tabular-nums">
            {resolved + 1} / {TOUR_STEPS.length}
          </span>
          <div className="flex items-center gap-2">
            {!isLast && (
              <Button type="button" size="sm" variant="ghost" onClick={onClose}>
                {t("judgingTourSkip")}
              </Button>
            )}
            {!step.action && (
              <Button
                type="button"
                size="sm"
                onClick={() => (isLast ? onClose() : setIndex(resolved + 1))}
              >
                {t(isLast ? "done" : "next")}
              </Button>
            )}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
