"use client";

import { type PointerEvent, useRef } from "react";

const SETTLE_MS = 400;

function poseOf(target: Element) {
  const { transform, translate, rotate, opacity } = getComputedStyle(target);
  return { transform, translate, rotate, opacity };
}

const isStyled = (animation: Animation) => animation instanceof CSSAnimation;

/** A finished animation is no longer listed anywhere, so its part is given it again. */
function restart(part: SVGElement) {
  for (const settling of part.getAnimations()) settling.cancel();
  part.style.animation = "none";
  part.getAnimations();
  part.style.animation = "";
  return part.getAnimations().filter(isStyled);
}

/** H20, H38: a drawing plays once when it appears, and again for as long as a mouse stays on it. */
export function useDrawingMotion() {
  const playing = useRef<Animation[]>([]);

  function play(drawing: SVGSVGElement) {
    if (!drawing.getAnimations) return;
    playing.current = [...drawing.querySelectorAll<SVGElement>("*")]
      .filter((part) => getComputedStyle(part).animationName !== "none")
      .flatMap((part) => {
        const running = part.getAnimations().filter(isStyled);
        return running.length > 0 ? running : restart(part);
      })
      .filter((animation) => animation.effect?.getTiming().iterations !== Number.POSITIVE_INFINITY);
    for (const { effect } of playing.current)
      effect?.updateTiming({ iterations: Number.POSITIVE_INFINITY });
  }
  function settle() {
    const poses = playing.current.map((animation) => {
      const target = (animation.effect as KeyframeEffect).target as Element;
      return { target, pose: poseOf(target) };
    });
    for (const animation of playing.current) animation.cancel();
    playing.current = [];
    for (const { target, pose } of poses)
      target.animate([pose, poseOf(target)], {
        duration: SETTLE_MS,
        easing: "cubic-bezier(0, 0, 0.58, 1)",
      });
  }
  return {
    onPointerEnter: ({ pointerType, currentTarget }: PointerEvent<SVGSVGElement>) => {
      if (pointerType === "mouse") play(currentTarget);
    },
    onPointerLeave: ({ pointerType }: PointerEvent) => {
      if (pointerType === "mouse") settle();
    },
  };
}
