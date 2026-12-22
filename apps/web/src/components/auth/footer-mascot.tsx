"use client";

import { useEffect, useRef, useState } from "react";
import { Sketch } from "@/components/common/empty-art";
import { BRAND_ARTWORK } from "@/lib/brand-artwork";

/** Pixels per second, and the pause between strolls. */
const SPEED = 36;
const REST_MS = 9_000;
/** How far a stroll goes from where she lives, always towards the middle and back. */
const STROLL = 150;

const Part = ({ name, markup }: { name: string; markup: string }) => (
  // biome-ignore lint/security/noDangerouslySetInnerHtml: constants from mascot-art.
  <g data-part={name} dangerouslySetInnerHTML={{ __html: markup }} />
);

/**
 * The mascot on the footer's line: she looks at the active field, closes her eyes at a password and
 * now and then walks a few steps. Decorative; with reduced motion she does not walk.
 */
export function FooterMascot() {
  const root = useRef<HTMLDivElement>(null);
  const [shy, setShy] = useState(false);

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const legs = element.querySelectorAll("[data-part=leg]");
    let away = false;
    let frame = 0;

    const look = () => {
      const field = document.activeElement;
      setShy(field instanceof HTMLInputElement && field.type === "password");
      const gaze = element.querySelector("[data-look]");
      if (!field?.matches("input, textarea, select, [role=combobox]"))
        return gaze?.removeAttribute("transform");
      const box = element.getBoundingClientRect();
      const target = field.getBoundingClientRect();
      const dx = target.left + target.width / 2 - (box.left + box.width / 2);
      const dy = target.top + target.height / 2 - box.top;
      const far = Math.hypot(dx, dy) || 1;
      const side = element.dataset.facing === "right" ? -1 : 1;
      gaze?.setAttribute("transform", `translate(${(dx / far) * side * 1.4} ${(dy / far) * 1.2})`);
    };
    const stroll = () => {
      if (calm.matches || document.hidden || frame) return;
      const from = away ? -STROLL : 0;
      const to = away ? 0 : -STROLL;
      away = !away;
      element.dataset.facing = to < from ? "left" : "right";
      let start: number | undefined;
      const walk = (now: number) => {
        start ??= now;
        const seconds = (now - start) / 1000;
        const progress = Math.min(1, (seconds * SPEED) / STROLL);
        element.style.translate = `${from + (to - from) * progress}px 0`;
        const swing = progress < 1 ? Math.sin(seconds * 9) * 12 : 0;
        legs.forEach((leg, index) => {
          const [x, y] = BRAND_ARTWORK?.mascot.legs[index]?.hip ?? [0, 0];
          leg.setAttribute("transform", `rotate(${index ? -swing : swing} ${x} ${y})`);
        });
        frame = progress < 1 ? requestAnimationFrame(walk) : 0;
        if (!frame) look();
      };
      frame = requestAnimationFrame(walk);
    };
    // The reveal button changes the field's type after its click.
    const lookSoon = () => requestAnimationFrame(look);

    look();
    const timer = setInterval(stroll, REST_MS);
    document.addEventListener("focusin", look);
    document.addEventListener("focusout", lookSoon);
    document.addEventListener("click", lookSoon);
    return () => {
      clearInterval(timer);
      cancelAnimationFrame(frame);
      document.removeEventListener("focusin", look);
      document.removeEventListener("focusout", lookSoon);
      document.removeEventListener("click", lookSoon);
    };
  }, []);

  if (!BRAND_ARTWORK) return null;
  const { box, body, beak, eyes, legs } = BRAND_ARTWORK.mascot;
  return (
    <div
      ref={root}
      aria-hidden="true"
      data-footer-mascot=""
      className="group/mascot pointer-events-none absolute right-8 bottom-full hidden select-none md:block lg:right-16"
    >
      <Sketch
        viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}
        className="h-28 w-auto group-data-[facing=right]/mascot:-scale-x-100"
      >
        {legs.map(({ markup }) => (
          <Part key={markup} name="leg" markup={markup} />
        ))}
        <Part name="body" markup={body} />
        <g data-look="">
          <Part name="beak" markup={beak} />
          <Part name="eyes" markup={shy ? eyes.closed : eyes.open} />
        </g>
      </Sketch>
    </div>
  );
}
