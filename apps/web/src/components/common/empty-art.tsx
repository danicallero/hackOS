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
  | "scanNfc";

/**
 * Loose, hand-drawn line doodles for empty states (docs/DESIGN.md §6): wobbly
 * strokes in the text color over one soft accent blob. They carry no meaning
 * of their own, so they are hidden from assistive technology.
 */
const PHONE_IN_HAND = (
  <g transform="rotate(-5 68 50)">
    <path
      d="M56 8h24c4 0 6 2 6 6v38c0 4-2 6-6 6H56c-4 0-6-2-6-6V14c0-4 2-6 6-6z"
      fill="var(--secondary)"
    />
    <path d="M62 15h12" />
    <path d="M86 28c6-2 11 0 11 4s-4 6-11 5M86 40c6-2 11 0 11 4s-4 6-11 5M86 52c5-1 8 1 8 4s-3 4-8 4" />
    <path d="M49 54c-2 8-1 14 2 20 3 6 6 9 8 16M88 62c1 9-2 16-8 22" />
    <path
      d="M49 82c-5-9-2-17 4-21 4-3 8-6 11-10 3-4 9-1 7 4-2 6-7 12-12 17-3 4-6 7-10 10z"
      fill="var(--secondary)"
    />
  </g>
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
    <g strokeWidth="2.2" transform="rotate(-6 60 50)">
      <path
        d="M38 60c2-8 10-12 20-12s22 2 24 10c1 10-4 20-6 28H44c-4-6-6-16-6-26z"
        fill="var(--secondary)"
        stroke="none"
      />
      <path d="M40 87c8-8 11-17 7-26-3-7-10-10-14-16-3-3 0-6 4-4 4 2 8 6 12 11" />
      <path d="M46 52c-2-10-3-20-1-28 1-5 8-4 8 1 0 8 0 18 1 26" />
      <path d="M55 50c0-14 0-26 2-36 1-5 9-4 9 1 0 12 0 24-1 35" />
      <path d="M67 50c1-10 3-20 6-27 2-4 8-2 7 3-1 8-3 16-5 25" />
      <path d="M78 54c3-6 6-11 10-14 4-3 7 0 5 4-3 6-6 12-8 18-1 6-3 14-3 24" />
    </g>
  ),
  stop: (
    <g strokeWidth="2.2">
      <path
        d="M40 58c1-6 8-9 20-9s20 3 21 9c1 10-2 18-3 28H44c-4-8-5-18-4-28z"
        fill="var(--secondary)"
        stroke="none"
      />
      <path d="M42 87c6-8 8-14 4-22-3-6-10-10-14-15-3-3 0-6 4-4 5 3 9 8 12 13" />
      <path d="M47 55c-1-10-1-20 0-28 1-5 8-5 9 0 0 9 0 19 0 28" />
      <path d="M57 53c0-14 0-28 1-39 1-5 9-5 9 0 0 12 0 26 0 39" />
      <path d="M68 54c0-10 0-20 2-28 1-5 8-4 8 1 0 9 0 18-1 28" />
      <path d="M79 58c1-6 2-12 4-16 2-4 7-2 6 2-1 8-3 14-5 22-1 8-2 14-2 22" />
      <path d="M20 22l-7-4M20 38l-9 1M100 22l7-4M100 38l9 1" />
    </g>
  ),
  scanQr: (
    <g strokeWidth="2.2">
      <path
        d="M6 26c0-3 2-5 5-5h20c3 0 5 2 5 5v20c0 3-2 5-5 5H11c-3 0-5-2-5-5z"
        fill="var(--secondary)"
      />
      <path
        d="M12 27h7v7h-7zM25 27h7v7h-7zM12 40h7v7h-7zM25 40h4v4h-4z"
        fill="currentColor"
        strokeWidth="1.5"
      />
      <path d="M42 31l5-3M42 39h5M42 47l5 3" />
      {PHONE_IN_HAND}
    </g>
  ),
  scanNfc: (
    <g strokeWidth="2.2">
      <path d="M4 34c8-2 14-2 22 0M4 68c8 2 14 2 22 0" />
      <path
        d="M16 28c4-2 8-2 12 0 2 12 2 28 0 42-4 2-8 2-12 0-2-14-2-30 0-42z"
        fill="var(--secondary)"
      />
      <path d="M19 44h6v10h-6z" strokeWidth="2" />
      <path d="M36 42c3 4 3 10 0 14M43 36c5 7 5 19 0 26" />
      {PHONE_IN_HAND}
    </g>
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
      <g filter="url(#empty-art-rough)">{ART[kind]}</g>
    </svg>
  );
}
