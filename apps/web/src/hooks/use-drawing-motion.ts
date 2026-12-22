"use client";

import { type PointerEvent, useEffect, useRef } from "react";

const SETTLE_MS = 400;

function poseOf(target: Element) {
  const { transform, translate, rotate, opacity } = getComputedStyle(target);
  return { transform, translate, rotate, opacity };
}

/** H20, H38: a drawing plays once when it appears, and again for as long as a mouse stays on it. */
export function useDrawingMotion<T extends HTMLElement = HTMLDivElement>() {
  const root = useRef<T>(null);
  const motion = useRef<Animation[]>([]);
  useEffect(() => {
    // Finished animations are no longer listed, so they are kept from the start.
    motion.current = root.current?.getAnimations?.({ subtree: true }) ?? [];
  }, []);

  function play() {
    for (const animation of motion.current) {
      animation.effect?.updateTiming({ iterations: Number.POSITIVE_INFINITY });
      if (animation.playState !== "running") animation.play();
    }
  }
  function settle() {
    const poses = motion.current.map((animation) => {
      const target = (animation.effect as KeyframeEffect).target as Element;
      return { target, pose: poseOf(target) };
    });
    for (const animation of motion.current) animation.cancel();
    for (const { target, pose } of poses)
      target.animate([pose, poseOf(target)], {
        duration: SETTLE_MS,
        easing: "cubic-bezier(0, 0, 0.58, 1)",
      });
  }
  return {
    ref: root,
    onPointerEnter: (event: PointerEvent) => event.pointerType === "mouse" && play(),
    onPointerLeave: (event: PointerEvent) => event.pointerType === "mouse" && settle(),
  };
}
