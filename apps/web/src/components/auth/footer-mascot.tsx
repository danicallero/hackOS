"use client";

import { useEffect, useRef } from "react";
import { type Eyes, useAudience } from "@/components/auth/use-audience";
import { Sketch } from "@/components/common/empty-art";
import { BRAND_ARTWORK } from "@/lib/brand-artwork";

/** Pixels per second. */
const STROLL_SPEED = 40;
const TROT_SPEED = 320;
/** Towards the middle and back, when nobody needs her. */
const STROLL = 170;
/** Room left between a mascot and the card it comes to watch. */
const CARD_GAP = 28;
/** Something small happens this often while nobody types. */
const IDLE_MS = 3_500;

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const Part = ({ name, markup }: { name: string; markup: string }) => (
  // biome-ignore lint/security/noDangerouslySetInnerHtml: constants from mascot-art.
  <g data-part={name} dangerouslySetInnerHTML={{ __html: markup }} />
);

function Emilia({ eyes, className }: { eyes: Eyes; className?: string }) {
  if (!BRAND_ARTWORK) return null;
  const { box, body, beak, eyes: look, legs } = BRAND_ARTWORK.mascot;
  return (
    <Sketch viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`} className={className}>
      {legs.map(({ markup }) => (
        <Part key={markup} name="leg" markup={markup} />
      ))}
      <Part name="body" markup={body} />
      <g data-look="">
        <Part name="beak" markup={beak} />
        <Part name="eyes" markup={look[eyes]} />
      </g>
    </Sketch>
  );
}

function move(
  element: Element | null | undefined,
  frames: Keyframe[],
  duration: number,
  delay = 0,
) {
  element?.animate(frames, { duration, delay, easing: "ease" });
}

const hop = (element: Element | null | undefined, height: number, delay = 0) =>
  move(
    element,
    [
      { transform: "scale(1.08, .88)" },
      { transform: `translateY(${-height}px) scale(.95, 1.08)` },
      { transform: "scale(1.06, .92)" },
      { transform: "none" },
    ],
    380,
    delay,
  );

/** What each friend does by itself. */
const TRICKS: Record<string, (element: Element) => void> = {
  crab: (element) =>
    move(
      element,
      [
        { transform: "none" },
        { transform: "translateX(-22px) rotate(-8deg)" },
        { transform: "translateX(-10px) rotate(8deg)" },
        { transform: "translateX(14px) rotate(-8deg)" },
        { transform: "translateX(6px) rotate(6deg)" },
        { transform: "none" },
      ],
      1_500,
    ),
  scallop: (element) =>
    move(
      element,
      [
        { transform: "none" },
        { transform: "scale(1.15, .75)" },
        { transform: "scale(.9, 1.15)" },
        { transform: "scale(1.15, .75)" },
        { transform: "none" },
      ],
      900,
    ),
  shrimp: (element) =>
    move(
      element,
      [
        { transform: "none" },
        { transform: "rotate(14deg) scaleY(.9)" },
        { transform: "translateY(-30px) rotate(-22deg)" },
        { transform: "rotate(8deg) scaleY(.94)" },
        { transform: "none" },
      ],
      850,
    ),
};

/**
 * H1-H5: the mascot and her friends live on the footer's line and take part in the form. A field
 * brings them to the card to look at it, each key makes a friend jump, and a hidden password makes
 * all of them look away. Decorative; with reduced motion only their eyes change.
 */
export function FooterMascot() {
  const root = useRef<HTMLDivElement>(null);
  const emilia = useRef<HTMLDivElement>(null);
  const friends = useRef<HTMLDivElement>(null);
  const walk = useRef<(target: number, speed: number) => void>(() => {});
  const { field, eyes } = useAudience(root);
  const watching = field !== null;

  useEffect(() => {
    const element = emilia.current;
    if (!element) return;
    const legs = element.querySelectorAll("[data-part=leg]");
    let position = 0;
    let frame = 0;
    walk.current = (target, speed) => {
      cancelAnimationFrame(frame);
      if (calm() || target === position) return;
      const from = position;
      const seconds = Math.abs(target - from) / speed;
      element.dataset.facing = target < from ? "left" : "right";
      let start: number | undefined;
      const step = (now: number) => {
        start ??= now;
        const elapsed = (now - start) / 1000;
        const progress = Math.min(1, elapsed / seconds);
        position = from + (target - from) * progress;
        element.style.translate = `${position}px 0`;
        const swing = progress < 1 ? Math.sin(elapsed * (speed > STROLL_SPEED ? 26 : 9)) * 16 : 0;
        legs.forEach((leg, index) => {
          const [x, y] = BRAND_ARTWORK?.mascot.legs[index]?.hip ?? [0, 0];
          leg.setAttribute("transform", `rotate(${index ? -swing : swing} ${x} ${y})`);
        });
        if (progress < 1) frame = requestAnimationFrame(step);
        else element.dataset.facing = "left";
      };
      frame = requestAnimationFrame(step);
    };
    return () => {
      cancelAnimationFrame(frame);
      walk.current = () => {};
    };
  }, []);

  useEffect(() => {
    const members = [...(friends.current?.querySelectorAll("[data-member]") ?? [])];
    if (!watching) {
      let turn = 0;
      let away = false;
      const idle = setInterval(() => {
        if (calm() || document.hidden) return;
        const next = turn++ % (members.length + 1);
        const member = members[next];
        if (member instanceof HTMLElement) return TRICKS[member.dataset.member ?? ""]?.(member);
        away = !away;
        walk.current(away ? -STROLL : 0, STROLL_SPEED);
      }, IDLE_MS);
      return () => clearInterval(idle);
    }
    if (calm()) return;
    const card = document.querySelector("[data-auth-card]")?.getBoundingClientRect();
    const stage = root.current?.getBoundingClientRect();
    if (card && stage && emilia.current && friends.current) {
      const home = stage.left + emilia.current.offsetLeft;
      const group = stage.left + friends.current.offsetLeft + friends.current.offsetWidth;
      walk.current(Math.min(0, card.right + CARD_GAP - home), TROT_SPEED);
      friends.current.style.translate = `${Math.max(0, card.left - CARD_GAP - group)}px 0`;
    }
    members.forEach((member, index) => {
      hop(member, 26, index * 110);
    });
    let key = 0;
    const onInput = () => hop(members[key++ % members.length], 18);
    const onSubmit = () => {
      members.forEach((member, index) => {
        hop(member, 34, index * 80);
      });
      hop(emilia.current?.firstElementChild, 30, 120);
    };
    document.addEventListener("input", onInput);
    document.addEventListener("submit", onSubmit, true);
    return () => {
      document.removeEventListener("input", onInput);
      document.removeEventListener("submit", onSubmit, true);
      if (friends.current) friends.current.style.translate = "";
      walk.current(0, TROT_SPEED / 2);
    };
  }, [watching]);

  if (!BRAND_ARTWORK) return null;
  const { height, members } = BRAND_ARTWORK.mascotFriends;
  return (
    <div
      ref={root}
      aria-hidden="true"
      data-footer-mascot=""
      data-watching={watching || undefined}
      data-eyes={eyes}
      className="auth-cast pointer-events-none absolute inset-x-0 bottom-full mx-auto hidden max-w-7xl select-none md:block"
    >
      <div ref={friends} className="auth-friends absolute bottom-0 left-4 hidden sm:left-6 lg:flex">
        {members.map(({ name, x, width, at, markup, eyes: look }) => (
          <div key={name} className="auth-friend" data-name={name}>
            <div data-member={name} className="origin-bottom">
              <Sketch
                viewBox={`${x} 0 ${width} ${height}`}
                className="h-16 w-auto max-w-none xl:h-24"
              >
                <g transform={`translate(${at.join(" ")})`}>
                  <Part name="friend" markup={markup} />
                  {look && (
                    <g data-look="">
                      <Part name="friend-eyes" markup={eyes === "open" ? look.open : look.closed} />
                    </g>
                  )}
                </g>
              </Sketch>
            </div>
          </div>
        ))}
      </div>
      <div ref={emilia} className="group/mascot absolute right-4 bottom-0 sm:right-6">
        <div className="auth-emilia">
          <Emilia
            eyes={eyes}
            className="h-28 w-auto max-w-none group-data-[facing=right]/mascot:-scale-x-100 xl:h-44"
          />
        </div>
      </div>
    </div>
  );
}

/** On a phone there is no room beside the card, so she looks out from behind its top edge. */
export function CardMascot() {
  const root = useRef<HTMLDivElement>(null);
  const { field, eyes } = useAudience(root);
  return (
    <div
      ref={root}
      aria-hidden="true"
      data-card-mascot=""
      data-watching={field !== null || undefined}
      data-eyes={eyes}
      className="auth-cast pointer-events-none absolute inset-x-4 top-0 hidden h-14 select-none md:hidden!"
    >
      <div className="auth-peek absolute top-3 right-8">
        <Emilia eyes={eyes} className="h-28 w-auto max-w-none" />
      </div>
    </div>
  );
}
