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
  | "shop";

/**
 * Loose, hand-drawn line doodles for empty states (docs/DESIGN.md §6): wobbly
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
        strokeWidth="2"
      />
      <path d="M58 18h10" />
    </g>
    <path d="M96 6l3 4M103 12l4 1" />
    <path
      d="M42 84c0-10-4-16-10-22-5-5-8-10-5-13 3-3 8 1 16 8-1-12-1-24 1-32 1-6 9-6 10 0 0 7 1 15 1 21 0-10 0-21 2-28 1-6 8-6 9 0 0 10 0 20 0 28 1-8 2-16 4-21 2-5 8-4 8 2 0 7-1 13-1 21 2-6 4-10 6-12 3-3 7 0 6 5-1 9-3 17-4 25-1 6-3 12-3 18"
      transform="translate(36 30) scale(0.62) rotate(26 60 50)"
      strokeWidth="4.5"
    />
  </>
);

const ART: Record<EmptyArtKind, React.ReactNode> = {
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
      <path d="M74 62l22 20" strokeWidth="4" />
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
      <path d="M38 54h3M54 54h3M70 54h3M86 54h3M38 66h3M54 66h3M70 66h3" strokeWidth="3.5" />
    </>
  ),
  people: (
    <>
      <circle cx="74" cy="52" r="24" fill="var(--secondary)" stroke="none" />
      <circle cx="40" cy="34" r="9" />
      <path d="M22 74c0-10 7-16 15-16 4 0 8 1 11 4" />
      <circle cx="74" cy="36" r="12" />
      <path d="M48 78c0-13 10-20 26-20s26 7 26 20z" />
    </>
  ),
  hand: (
    <>
      <circle cx="62" cy="52" r="26" fill="var(--secondary)" stroke="none" />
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
          strokeWidth="1.5"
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
        <path d="M20 44h5v10h-5z" strokeWidth="2" />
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

export function EmptyArt({ kind, className }: { kind: EmptyArtKind; className?: string }) {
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
        <g filter="url(#empty-art-grit)">{ART[kind]}</g>
      </g>
    </svg>
  );
}
