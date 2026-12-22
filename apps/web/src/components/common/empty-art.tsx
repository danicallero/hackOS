"use client";

import { createArtRotation } from "@hackos/shared/art-rotation";
import { GENERIC_LOST_ART } from "@hackos/shared/mascot-art";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { boil } from "@/components/common/boiling-line";
import { EMPTY_ICONS } from "@/components/common/empty-icons";
import { BRAND_ARTWORK } from "@/lib/brand-artwork";
import { cn } from "@/lib/utils";

export type EmptyArtKind =
  | "inbox"
  | "list"
  | "search"
  | "calendar"
  | "people"
  | "folder"
  | "hand"
  | "stop"
  | "scanQr"
  | "scanNfc"
  | "shop"
  | "clock"
  | "envelope"
  | "diploma"
  | "chart"
  | "none"
  | "megaphone"
  | "bell"
  | "document"
  | "trophy"
  | "challenges"
  | "shield"
  | "link"
  | "ticket"
  | "warning"
  | "star"
  | "history"
  | "done"
  | "party"
  | "sad"
  | "gift"
  | "goodbye"
  | "ship"
  | "blocks"
  | "queue"
  | "queueWaiting"
  | "queueGetReady"
  | "queueGoToDoor"
  | "queueEnterNow"
  | "queuePresenting"
  | "queueDone"
  | "lost";

/**
 * docs/design-web.md § Empty, error and status. Decorative, so hidden from assistive technology.
 */
const rotation = createArtRotation(
  (key) => window.localStorage.getItem(`hackos:art:${key}`),
  (key, value) => window.localStorage.setItem(`hackos:art:${key}`, value),
);

/** Markup shared with mobile; it is constant, never user input. */
function drawing(markup: string) {
  // biome-ignore lint/security/noDangerouslySetInnerHtml: constants from mascot-art.
  return <g dangerouslySetInnerHTML={{ __html: markup }} />;
}

/** The kinds the mascot draws when the deployment has one; their variants take turns. */
const MASCOT: Partial<Record<EmptyArtKind, readonly string[]>> = BRAND_ARTWORK?.emptyArt ?? {
  lost: [GENERIC_LOST_ART],
};

/**
 * The variant for this appearance. It is chosen after mount, so the server's
 * markup matches and no other variant is painted first.
 */
function useVariant(kind: EmptyArtKind, count: number, fixed?: number) {
  const [variant, setVariant] = useState<number | null>(fixed ?? (count < 2 ? 0 : null));
  useLayoutEffect(() => {
    if (fixed !== undefined || count < 2) return setVariant(fixed ?? 0);
    setVariant(rotation.acquire(kind, count));
    return () => rotation.release(kind);
  }, [kind, count, fixed]);
  return variant;
}

const TROPHY = (
  <>
    <path d="M42 18h36v24c0 12-8 20-18 20s-18-8-18-20z" fill="var(--muted)" />
    <path d="M42 26H28c0 14 6 20 16 22M78 26h14c0 14-6 20-16 22" />
    <path d="M60 62v12M46 80h28M50 74h20" />
    <path d="M92 12l4-5M98 20l7-2M28 12l-4-5" />
  </>
);

const ART: Record<Exclude<EmptyArtKind, "lost">, React.ReactNode> = {
  inbox: (
    <>
      <path
        d="M22 46c8-6 18-9 38-9s30 3 38 9l-3 26c-1 4-3 6-7 6H32c-4 0-6-2-7-6z"
        fill="var(--muted)"
        stroke="none"
      />
      <path d="M20 48l9-22c1-3 3-4 6-4h50c3 0 5 1 6 4l9 22" />
      <path d="M20 48h25c1 7 6 11 15 11s14-4 15-11h25" />
      <path d="M21 49l-1 24c0 4 3 6 6 6h68c3 0 6-2 6-6l-1-24" />
      <path d="M52 34l3 4 6-8" />
      <path d="M96 20l2 5M104 28l5 1M99 12l1-4" />
    </>
  ),
  list: (
    <>
      <path
        d="M30 24c1-3 3-4 6-4h48c3 0 5 1 6 4l2 46c0 4-2 6-6 6H34c-4 0-6-2-6-6z"
        fill="var(--muted)"
        stroke="none"
      />
      <path d="M32 21h56c3 0 4 2 4 5l-1 47c0 3-2 5-5 5H35c-3 0-5-2-5-5l-1-47c0-3 1-5 3-5z" />
      <path d="M48 16h24v10H48z" />
      <path d="M42 42h4M52 42.5h26M42 54h4M52 54.5h20M42 66h4M52 66.5h24" />
    </>
  ),
  search: (
    <>
      <circle cx="54" cy="42" r="26" fill="var(--muted)" stroke="none" />
      <path d="M54 18c14-1 27 9 27 24s-11 26-26 26-26-11-26-25 11-24 25-25z" />
      <path d="M74 62l22 20" />
      <path d="M42 36c3-5 8-7 13-7" />
      <path d="M92 26l2 5M100 34l5 0M97 18l2-4" />
    </>
  ),
  calendar: drawing(EMPTY_ICONS.calendar),
  people: drawing(EMPTY_ICONS.people),
  hand: drawing(EMPTY_ICONS.hand),
  stop: drawing(EMPTY_ICONS.stop),
  scanQr: drawing(EMPTY_ICONS.scanQr),
  scanNfc: drawing(EMPTY_ICONS.scanNfc),
  shop: drawing(EMPTY_ICONS.shop),
  clock: (
    <>
      <circle cx="60" cy="50" r="28" fill="var(--muted)" stroke="none" />
      <circle cx="58" cy="48" r="27" />
      <path d="M58 48V30M58 48l12 8" />
      <path d="M58 24v3M58 69v3M31 48h3M82 48h3" strokeWidth="2.2" />
      <path d="M36 24c-6-3-11 0-12 5" />
      <path d="M80 24c6-3 11 0 12 5" />
      <path d="M44 76l-6 9M72 76l6 9" />
      <path d="M92 14l4-5M98 22l7-2" />
    </>
  ),
  envelope: (
    <>
      <path
        d="M24 38l36 22 36-22v38H24z"
        fill="var(--muted)"
        stroke="none"
        transform="translate(2 2)"
      />
      <rect x="22" y="32" width="76" height="50" rx="6" fill="var(--card)" />
      <path d="M24 36l36 26 36-26" />
      <path d="M24 80l26-22M96 80L70 58" strokeWidth="2.2" />
      <path d="M92 14l4-5M98 22l7-2M26 18l-4-5" />
    </>
  ),
  diploma: (
    <>
      <rect
        x="20"
        y="22"
        width="80"
        height="52"
        rx="5"
        fill="var(--muted)"
        stroke="none"
        transform="translate(3 3)"
      />
      <rect x="20" y="22" width="80" height="52" rx="5" fill="var(--card)" />
      <path d="M32 38h38M32 48h28" />
      <path d="M32 60h20" strokeWidth="2.2" />
      <circle cx="80" cy="58" r="9" fill="var(--muted)" />
      <path d="M75 65l-3 14 8-5 8 5-3-14" fill="var(--card)" />
      <path d="M92 12l4-5M98 20l7-2M24 12l-4-5" />
    </>
  ),
  chart: drawing(EMPTY_ICONS.chart),
  none: (
    <>
      <circle cx="62" cy="52" r="28" fill="var(--muted)" stroke="none" />
      <circle cx="60" cy="50" r="27" />
      <path d="M49 39l22 22M71 39L49 61" />
      <path d="M96 14l4-5M102 22l7-2M24 14l-4-5" />
    </>
  ),
  megaphone: (
    <>
      <path d="M26 42h14l34-16v52L40 62H26a4 4 0 0 1-4-4V46a4 4 0 0 1 4-4z" fill="var(--muted)" />
      <path d="M40 42v20M34 62l4 18h10l-4-18" />
      <path d="M74 26v52" />
      <path d="M84 40c5 6 5 14 0 20" />
      <path d="M92 30c9 10 9 30 0 40" />
      <path d="M96 12l4-5M104 20l6-2" />
    </>
  ),
  bell: drawing(EMPTY_ICONS.bell),
  document: drawing(EMPTY_ICONS.document),
  trophy: TROPHY,
  challenges: TROPHY,
  shield: drawing(EMPTY_ICONS.shield),
  link: drawing(EMPTY_ICONS.link),
  ticket: drawing(EMPTY_ICONS.ticket),
  warning: drawing(EMPTY_ICONS.warning),
  star: drawing(EMPTY_ICONS.star),
  history: drawing(EMPTY_ICONS.history),
  done: drawing(EMPTY_ICONS.done),
  party: drawing(EMPTY_ICONS.party),
  sad: drawing(EMPTY_ICONS.sad),
  gift: drawing(EMPTY_ICONS.gift),
  goodbye: drawing(EMPTY_ICONS.hand),
  ship: drawing(EMPTY_ICONS.ship),
  blocks: drawing(EMPTY_ICONS.blocks),
  queue: drawing(EMPTY_ICONS.people),
  queueWaiting: drawing(EMPTY_ICONS.history),
  queueGetReady: drawing(EMPTY_ICONS.bell),
  queueGoToDoor: drawing(EMPTY_ICONS.people),
  queueEnterNow: drawing(EMPTY_ICONS.hand),
  queuePresenting: drawing(EMPTY_ICONS.chart),
  queueDone: drawing(EMPTY_ICONS.done),
  folder: (
    <>
      <path
        d="M22 34h30l8 8h38l2 32c0 3-2 5-5 5H27c-3 0-5-2-5-5z"
        fill="var(--muted)"
        stroke="none"
      />
      <path d="M24 28c0-3 2-5 5-5h20l9 9h38c3 0 5 2 5 5l-2 36c0 3-2 5-5 5H29c-3 0-5-2-5-5z" />
      <path d="M24 38h68" />
      <path d="M96 18l3 5M104 26l5 0" />
    </>
  ),
};

export const EMPTY_ART_KINDS = [...Object.keys(ART), "lost"] as EmptyArtKind[];

/** Wider than the canvas: a filter cuts off whatever a drawing overhangs beyond its region. */
const FILTER_REGION = { x: -20, y: -20, width: 160, height: 130 };

/** How many drawings a kind takes turns with. */
export const emptyArtVariants = (kind: EmptyArtKind) => MASCOT[kind]?.length ?? 1;

/** The pen of every drawing: rough strokes whose outline never quite holds still. */
export function Sketch({
  viewBox,
  className,
  children,
}: {
  viewBox: string;
  className?: string;
  children: React.ReactNode;
}) {
  const id = `empty-art${useId().replace(/\W/g, "-")}`;
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => (svg.current ? boil(svg.current) : undefined), []);
  return (
    <svg
      ref={svg}
      viewBox={viewBox}
      overflow="visible"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("max-w-full shrink-0 text-foreground", className)}
    >
      {/* Displacement roughens strokes like pen on paper. */}
      <filter
        id={`${id}-rough`}
        filterUnits="userSpaceOnUse"
        {...FILTER_REGION}
        colorInterpolationFilters="sRGB"
      >
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.02"
          numOctaves="1"
          seed="7"
          result="noise"
        />
        <feDisplacementMap
          data-boil=""
          in="SourceGraphic"
          in2="noise"
          scale="2.4"
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>
      <filter
        id={`${id}-grit`}
        filterUnits="userSpaceOnUse"
        {...FILTER_REGION}
        colorInterpolationFilters="sRGB"
      >
        <feTurbulence
          data-boil=""
          type="fractalNoise"
          baseFrequency="0.25"
          numOctaves="2"
          seed="3"
          result="grain"
        />
        <feDisplacementMap
          in="SourceGraphic"
          in2="grain"
          scale="1.2"
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>
      <g filter={`url(#${id}-rough)`}>
        <g filter={`url(#${id}-grit)`}>{children}</g>
      </g>
    </svg>
  );
}

export function EmptyArt({
  kind,
  className,
  variant: fixed,
}: {
  kind: EmptyArtKind;
  className?: string;
  /** Pins one drawing; without it they take turns. */
  variant?: number;
}) {
  const mascot = MASCOT[kind];
  const variant = useVariant(kind, mascot?.length ?? 1, fixed);
  return (
    <Sketch viewBox="0 0 120 90" className={cn("h-32 w-44", className)}>
      {mascot
        ? variant !== null && drawing(mascot[variant] ?? mascot[0] ?? "")
        : ART[kind as Exclude<EmptyArtKind, "lost">]}
    </Sketch>
  );
}
