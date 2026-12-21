"use client";

import { createArtRotation } from "@hackos/shared/art-rotation";
import { type ArtShape, type ArtVariants, GENERIC_LOST_ART } from "@hackos/shared/lost-art";
import { useLayoutEffect, useState } from "react";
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
  | "shield"
  | "link"
  | "ticket"
  | "warning"
  | "star"
  | "history"
  | "filters"
  | "lost";

/**
 * Loose, hand-drawn line doodles for empty states (docs/design-web.md § Empty, error and status): wobbly
 * strokes in the text color over one soft accent blob. They carry no meaning
 * of their own, so they are hidden from assistive technology.
 */
const GRIT = (
  <filter
    id="empty-art-grit"
    filterUnits="userSpaceOnUse"
    x="-10"
    y="-10"
    width="140"
    height="110"
    colorInterpolationFilters="sRGB"
  >
    <feTurbulence type="fractalNoise" baseFrequency="0.25" numOctaves="2" seed="3" result="grain" />
    <feDisplacementMap
      in="SourceGraphic"
      in2="grain"
      scale="1.2"
      xChannelSelector="R"
      yChannelSelector="G"
    />
  </filter>
);

const HAND_ON_PHONE = (
  <>
    <g transform="translate(8 0) rotate(-6 66 30)">
      <path
        d="M52 8h24c4 0 6 2 6 6v36c0 4-2 6-6 6H52c-4 0-6-2-6-6V14c0-4 2-6 6-6z"
        fill="var(--secondary)"
        stroke="none"
      />
      <path
        d="M52 8h24c4 0 6 2 6 6v36c0 4-2 6-6 6H52c-4 0-6-2-6-6V14c0-4 2-6 6-6z"
        transform="translate(3 3)"
        strokeWidth="2.2"
      />
    </g>
    <path d="M96 6l3 4M103 12l4 1" />
    <path
      d="M42 84c0-10-4-16-10-22-5-5-8-10-5-13 3-3 8 1 16 8-1-12-1-24 1-32 1-6 9-6 10 0 0 7 1 15 1 21 0-10 0-21 2-28 1-6 8-6 9 0 0 10 0 20 0 28 1-8 2-16 4-21 2-5 8-4 8 2 0 7-1 13-1 21 2-6 4-10 6-12 3-3 7 0 6 5-1 9-3 17-4 25-1 6-3 12-3 18"
      transform="translate(36 30) scale(0.62) rotate(26 60 50)"
      strokeWidth="4.5"
    />
  </>
);

const rotation = createArtRotation(
  (key) => window.localStorage.getItem(`hackos:art:${key}`),
  (key, value) => window.localStorage.setItem(`hackos:art:${key}`, value),
);

/** A drawing kept as data, shared with mobile. */
function drawing(shapes: readonly ArtShape[]) {
  return shapes.map((shape) => (
    <path
      key={`${shape.d}${shape.shift ?? 0}`}
      d={shape.d}
      transform={shape.shift ? `translate(${shape.shift} ${shape.shift})` : undefined}
      fill={
        shape.fill === "ink"
          ? "currentColor"
          : shape.fill === "accent"
            ? "var(--secondary)"
            : "none"
      }
      stroke={shape.width === 0 ? "none" : undefined}
      strokeWidth={shape.width || undefined}
      strokeDasharray={shape.dash}
    />
  ));
}

/** The kinds the mascot draws when the deployment has one; their variants take turns. */
const MASCOT: Partial<Record<EmptyArtKind, ArtVariants>> = BRAND_ARTWORK
  ? { lost: BRAND_ARTWORK.lost, search: BRAND_ARTWORK.search }
  : { lost: GENERIC_LOST_ART };

/**
 * The variant for this appearance. It is chosen after mount, so the server's
 * markup matches and no other variant is painted first.
 */
function useVariant(kind: EmptyArtKind, count: number, fixed?: number) {
  const [variant, setVariant] = useState<number | null>(fixed ?? null);
  useLayoutEffect(() => {
    if (fixed !== undefined || count < 2) return setVariant(fixed ?? 0);
    setVariant(rotation.acquire(kind, count));
    return () => rotation.release(kind);
  }, [kind, count, fixed]);
  return variant;
}

const ART: Record<Exclude<EmptyArtKind, "lost">, React.ReactNode> = {
  inbox: (
    <>
      <path
        d="M22 46c8-6 18-9 38-9s30 3 38 9l-3 26c-1 4-3 6-7 6H32c-4 0-6-2-7-6z"
        fill="var(--secondary)"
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
        fill="var(--secondary)"
        stroke="none"
      />
      <path d="M32 21h56c3 0 4 2 4 5l-1 47c0 3-2 5-5 5H35c-3 0-5-2-5-5l-1-47c0-3 1-5 3-5z" />
      <path d="M48 16h24v10H48z" />
      <path d="M42 42h4M52 42.5h26M42 54h4M52 54.5h20M42 66h4M52 66.5h24" />
    </>
  ),
  search: (
    <>
      <circle cx="54" cy="42" r="26" fill="var(--secondary)" stroke="none" />
      <path d="M54 18c14-1 27 9 27 24s-11 26-26 26-26-11-26-25 11-24 25-25z" />
      <path d="M74 62l22 20" />
      <path d="M42 36c3-5 8-7 13-7" />
      <path d="M92 26l2 5M100 34l5 0M97 18l2-4" />
    </>
  ),
  calendar: (
    <>
      <path d="M26 30h70l3 44c0 3-2 5-5 5H29c-3 0-5-2-5-5z" fill="var(--secondary)" stroke="none" />
      <path d="M28 26h66c3 0 5 2 5 5l-1 42c0 4-2 6-6 6H30c-4 0-6-2-6-6l-1-42c0-3 2-5 5-5z" />
      <path d="M24 42h76" />
      <path d="M42 18v14M80 18v14" />
      <path d="M38 54h3M54 54h3M70 54h3M86 54h3M38 66h3M54 66h3M70 66h3" />
    </>
  ),
  people: (
    <>
      <path
        d="M52 48c1-14 13-23 26-21 14 2 23 13 21 27-2 13-13 24-27 22-13-2-21-14-20-28z"
        fill="var(--secondary)"
        stroke="none"
      />
      <circle cx="40" cy="34" r="9" />
      <path d="M22 74c0-10 7-16 15-16 4 0 8 1 11 4" />
      <circle cx="74" cy="36" r="12" />
      <path d="M48 78c0-13 10-20 26-20s26 7 26 20z" />
    </>
  ),
  hand: (
    <>
      <path
        d="M38 50c0-15 12-27 27-26 15 1 26 12 25 28-1 15-13 26-28 25-14-1-24-13-24-27z"
        fill="var(--secondary)"
        stroke="none"
      />
      <path
        transform="rotate(-6 60 50)"
        d="M42 84c0-10-4-16-10-22-5-5-8-10-5-13 3-3 8 1 16 8-1-12-1-24 1-32 1-6 9-6 10 0 0 7 1 15 1 21 0-10 0-21 2-28 1-6 8-6 9 0 0 10 0 20 0 28 1-8 2-16 4-21 2-5 8-4 8 2 0 7-1 13-1 21 2-6 4-10 6-12 3-3 7 0 6 5-1 9-3 17-4 25-1 6-3 12-3 18"
      />
    </>
  ),
  stop: (
    <>
      <circle cx="60" cy="54" r="26" fill="var(--secondary)" stroke="none" />
      <path d="M40 84c0-9-2-15-7-20-4-4-7-8-5-12 3-3 7 1 15 8-1-12-1-24 0-32 1-6 9-6 10 0 0 8 0 17 0 24 0-10 0-22 1-30 1-6 9-6 10 0 0 12 0 22 0 30 0-8 1-16 3-22 1-5 9-4 9 1 0 8-1 16-1 24 2-5 3-8 6-10 3-2 6 1 5 5-1 9-3 17-4 25-1 6-2 12-2 17" />
      <path d="M18 22l-6-4M16 38l-9 1M102 22l6-4M104 38l9 1" />
    </>
  ),
  scanQr: (
    <>
      <g transform="translate(0 0)">
        <path
          d="M8 24c0-3 2-5 5-5h20c3 0 5 2 5 5v22c0 3-2 5-5 5H13c-3 0-5-2-5-5z"
          fill="var(--secondary)"
          stroke="none"
        />
        <path
          d="M14 26h8v8h-8zM28 26h8v8h-8zM14 39h8v8h-8z"
          fill="currentColor"
          strokeWidth="2.2"
        />
        <path d="M38 29l4-3M38 37h4M38 45l4 3" />
      </g>
      {HAND_ON_PHONE}
    </>
  ),
  scanNfc: (
    <>
      <g transform="translate(0 -10)">
        <path d="M4 37c8-1 16-1 24 0M4 65c8 1 16 1 24 0" />
        <path
          d="M16 28c4-2 9-2 13 0 2 12 2 28 0 40-4 2-9 2-13 0-2-12-2-28 0-40z"
          fill="var(--secondary)"
          stroke="none"
        />
        <path d="M20 44h5v10h-5z" strokeWidth="2.2" />
        <path d="M30 40c3 3 3 7 0 10M35 36c4 5 4 12 0 17" />
      </g>
      {HAND_ON_PHONE}
    </>
  ),
  shop: (
    <>
      <path d="M32 40h56v42H72V62H52v20H32z" fill="var(--secondary)" stroke="none" />
      <path d="M35 43h56v42H75V65H55v20H35z" strokeWidth="2.2" />
      <path
        d="M28 18h64v18c0 5-4 8-8 8s-8-3-8-8c0 5-4 8-8 8s-8-3-8-8c0 5-4 8-8 8s-8-3-8-8c0 5-4 8-8 8s-8-3-8-8z"
        fill="var(--card)"
      />
      <path d="M44 18v18M60 18v18M76 18v18" />
      <path d="M98 14l4-5M104 24l7-2" />
    </>
  ),
  clock: (
    <>
      <circle cx="60" cy="50" r="28" fill="var(--secondary)" stroke="none" />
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
        fill="var(--secondary)"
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
        fill="var(--secondary)"
        stroke="none"
        transform="translate(3 3)"
      />
      <rect x="20" y="22" width="80" height="52" rx="5" fill="var(--card)" />
      <path d="M32 38h38M32 48h28" />
      <path d="M32 60h20" strokeWidth="2.2" />
      <circle cx="80" cy="58" r="9" fill="var(--secondary)" />
      <path d="M75 65l-3 14 8-5 8 5-3-14" fill="var(--card)" />
      <path d="M92 12l4-5M98 20l7-2M24 12l-4-5" />
    </>
  ),
  chart: (
    <>
      <rect x="24" y="52" width="16" height="26" rx="2" fill="var(--secondary)" />
      <rect x="48" y="34" width="16" height="44" rx="2" fill="var(--card)" />
      <rect x="72" y="42" width="16" height="36" rx="2" fill="var(--secondary)" />
      <path d="M16 80h88" />
      <path d="M26 30c10-4 18 2 28-8 8 8 16 0 30-6" strokeWidth="2.2" />
      <path d="M96 12l4-5M102 20l7-2M24 12l-4-5" />
    </>
  ),
  none: (
    <>
      <circle cx="62" cy="52" r="28" fill="var(--secondary)" stroke="none" />
      <circle cx="60" cy="50" r="27" />
      <path d="M49 39l22 22M71 39L49 61" />
      <path d="M96 14l4-5M102 22l7-2M24 14l-4-5" />
    </>
  ),
  megaphone: (
    <>
      <path
        d="M26 42h14l34-16v52L40 62H26a4 4 0 0 1-4-4V46a4 4 0 0 1 4-4z"
        fill="var(--secondary)"
      />
      <path d="M40 42v20M34 62l4 18h10l-4-18" />
      <path d="M74 26v52" />
      <path d="M84 40c5 6 5 14 0 20" />
      <path d="M92 30c9 10 9 30 0 40" />
      <path d="M96 12l4-5M104 20l6-2" />
    </>
  ),
  bell: (
    <>
      <path
        d="M60 22c-14 0-22 10-22 24v14l-8 10h60l-8-10V46c0-14-8-24-22-24z"
        fill="var(--secondary)"
      />
      <path d="M52 76a8 8 0 0 0 16 0" />
      <path d="M60 14v8" />
      <path d="M90 16l4-5M98 24l7-2M28 16l-4-5" />
    </>
  ),
  document: (
    <>
      <path d="M34 16h36l16 16v50H34z" fill="var(--secondary)" />
      <path d="M70 16v16h16" fill="var(--card)" />
      <path d="M44 48h32M44 58h32M44 68h20" />
      <path d="M94 14l4-5M100 22l7-2" />
    </>
  ),
  trophy: (
    <>
      <path d="M42 18h36v24c0 12-8 20-18 20s-18-8-18-20z" fill="var(--secondary)" />
      <path d="M42 26H28c0 14 6 20 16 22M78 26h14c0 14-6 20-16 22" />
      <path d="M60 62v12M46 80h28M50 74h20" />
      <path d="M92 12l4-5M98 20l7-2M28 12l-4-5" />
    </>
  ),
  shield: (
    <>
      <path d="M60 14l30 10v22c0 20-12 32-30 40-18-8-30-20-30-40V24z" fill="var(--secondary)" />
      <path d="M46 48l10 10 18-20" />
      <path d="M96 12l4-5M102 20l7-2M24 12l-4-5" />
    </>
  ),
  link: (
    <>
      <rect x="16" y="26" width="50" height="26" rx="13" fill="var(--secondary)" />
      <rect x="54" y="44" width="50" height="26" rx="13" fill="var(--card)" />
      <path d="M40 39h14M66 57h-8" strokeWidth="2.2" />
      <path d="M96 14l4-5M102 22l7-2" />
    </>
  ),
  ticket: (
    <>
      <path d="M20 32h80v14a8 8 0 0 0 0 16v14H20V62a8 8 0 0 0 0-16z" fill="var(--secondary)" />
      <path d="M72 32v8M72 50v4M72 64v8" strokeWidth="2.2" />
      <path d="M34 52h24M34 62h16" />
      <path d="M96 14l4-5M102 22l7-2M24 14l-4-5" />
    </>
  ),
  warning: (
    <>
      <path d="M60 16L100 82H20z" fill="var(--secondary)" strokeLinejoin="round" />
      <path d="M60 38v22" />
      <path d="M60 70v.5" />
      <path d="M96 14l4-5M102 22l7-2M24 14l-4-5" />
    </>
  ),
  star: (
    <>
      <path
        d="M60 16l12 26 28 3-21 19 6 28-25-14-25 14 6-28-21-19 28-3z"
        fill="var(--secondary)"
        strokeLinejoin="round"
      />
      <path d="M96 12l4-5M104 20l6-2M24 12l-4-5" />
    </>
  ),
  history: (
    <>
      <circle cx="60" cy="50" r="28" fill="var(--secondary)" stroke="none" />
      <path d="M32 50a28 28 0 1 1 8 20" />
      <path d="M22 44l10 8 8-10" />
      <path d="M60 34v18l12 8" />
      <path d="M96 14l4-5M102 22l7-2" />
    </>
  ),
  filters: (
    <>
      <path
        d="M14 48c0-16 15-28 38-28s42 10 41 28-17 30-40 30-39-12-39-30z"
        fill="var(--secondary)"
        stroke="none"
      />
      <path d="M28 14h30l16 16v50c0 3-2 5-5 5H28c-3 0-5-2-5-5V19c0-3 2-5 5-5z" />
      <path d="M58 14v16h16" />
      <path d="M33 46h22M33 58h14" />
      <path
        d="M80 48c11-1 20 7 20 18s-8 20-19 20-20-8-20-19 8-18 19-19z"
        fill="var(--background)"
      />
      <path d="M74 60l12 12M86 60l-12 12" />
      <path d="M94 80l14 14" />
    </>
  ),
  folder: (
    <>
      <path
        d="M22 34h30l8 8h38l2 32c0 3-2 5-5 5H27c-3 0-5-2-5-5z"
        fill="var(--secondary)"
        stroke="none"
      />
      <path d="M24 28c0-3 2-5 5-5h20l9 9h38c3 0 5 2 5 5l-2 36c0 3-2 5-5 5H29c-3 0-5-2-5-5z" />
      <path d="M24 38h68" />
      <path d="M96 18l3 5M104 26l5 0" />
    </>
  ),
};

export const EMPTY_ART_KINDS = [...Object.keys(ART), "lost"] as EmptyArtKind[];

/** How many drawings a kind takes turns with. */
export const emptyArtVariants = (kind: EmptyArtKind) => MASCOT[kind]?.length ?? 1;

export function EmptyArt({
  kind,
  className,
  variant: fixed,
}: {
  kind: EmptyArtKind;
  className?: string;
  /** Pins one drawing, for the design system; screens take turns. */
  variant?: number;
}) {
  const mascot = MASCOT[kind];
  const variant = useVariant(kind, mascot?.length ?? 1, fixed);
  return (
    <svg
      viewBox="0 0 120 90"
      overflow="visible"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("h-32 w-44 shrink-0 text-foreground", className)}
    >
      {/* A low-frequency displacement roughens every stroke like a pen on paper. */}
      <filter
        id="empty-art-rough"
        filterUnits="userSpaceOnUse"
        x="-10"
        y="-10"
        width="140"
        height="110"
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
          in="SourceGraphic"
          in2="noise"
          scale="2.4"
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>
      {GRIT}
      <g filter="url(#empty-art-rough)">
        <g filter="url(#empty-art-grit)">
          {mascot
            ? variant !== null && drawing(mascot[variant] ?? [])
            : ART[kind as Exclude<EmptyArtKind, "lost">]}
        </g>
      </g>
    </svg>
  );
}
