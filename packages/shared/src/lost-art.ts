/**
 * The mascot drawings of the empty-state set ("not found" and "no results"), on
 * its 120x90 canvas, for web and mobile (H55). Each kind has variants that take
 * turns (`art-rotation`). The `EMILIA_*` drawings are HackUDC's mascot and are
 * NOT covered by the AGPL (BRANDING.md): apps reach them only through their
 * `brand-artwork.ts`.
 */
export interface ArtShape {
  d: string;
  /** `accent` is the soft blob or prop behind the line art, `ink` a solid mark. Outline otherwise. */
  fill?: "accent" | "ink";
  /** Overrides the set's line width; 0 draws no outline. */
  width?: number;
  /** Offset of the blob from the outline it shadows. */
  shift?: number;
  dash?: string;
}

/** One or more drawings that take turns. */
export type ArtVariants = readonly (readonly ArtShape[])[];

const BODY =
  "M46 50C49 42 51 33 49 23C41 20 39 9 47 4C55-1 68 3 69 13C70 19 65 22 62 24C59 33 60 42 67 47C78 50 87 57 96 68C90 70 85 69 81 68C75 76 62 78 52 74C40 69 39 59 46 50z";
const PART_1: ArtShape = {
  d: "M49.2 10.9A2.6 4.2 32 1 1 44.8 8.1A2.6 4.2 32 1 1 49.2 10.9z",
  fill: "ink",
  width: 0,
};
const PART_2: ArtShape = {
  d: "M65.9 16A2.6 4.2 22 1 1 61.1 14A2.6 4.2 22 1 1 65.9 16z",
  fill: "ink",
  width: 0,
};
const PART_3: ArtShape = {
  d: "M50 13c2 0 3-2 5-1l1 3 4 5c-4-2-7-1-10 2 1-4 1-6 0-9z",
  fill: "ink",
  width: 1.4,
};
const PART_4: ArtShape = { d: "M56 75l-2 10m0 0l-8 2m8-2l6 2M69 75l3 9m0 0l-6 3m6-3l8 1" };
const PART_5: ArtShape = { d: "M88 32v.5", width: 4 };
const PART_6: ArtShape = { d: "M32 9l-6-3M31 18l-7 1" };

export const EMILIA_LOST_ART: ArtVariants = [
  [
    { d: BODY, fill: "accent", width: 0, shift: 3 },
    { d: BODY },
    PART_1,
    PART_2,
    PART_3,
    { d: "M59 55c11-2 23 3 32 13-12 2-26-1-32-13z" },
    { d: "M69 61l11 6", width: 2 },
    PART_4,
    { d: "M81 12c0-9 15-9 15-1 0 6-8 6-8 13" },
    PART_5,
    PART_6,
  ],
  [
    { d: BODY, fill: "accent", width: 0, shift: 3 },
    { d: BODY },
    PART_1,
    PART_2,
    PART_3,
    PART_4,
    { d: "M33 46l15-6 14 6 15-6 3 22-15 6-14-6-15 6z", fill: "accent" },
    { d: "M48 40l2 22M62 46l2 22", width: 2 },
    { d: "M39 56c4-5 7 3 12-1s6 6 14 1", width: 2, dash: "2 4" },
    { d: "M70 53l5 5m0-5l-5 5", width: 2.4 },
    { d: "M78 62c9-4 16 0 20 7-8 1-15 0-19-3", fill: "accent" },
    { d: "M33 58c-5-2-8 1-7 5 2 2 6 3 9 1", fill: "accent" },
    { d: "M82 14c0-8 13-8 13-1 0 5-7 5-7 11" },
    PART_5,
    PART_6,
  ],
  [
    { d: BODY, fill: "accent", width: 0, shift: 3 },
    { d: BODY },
    PART_1,
    PART_2,
    PART_3,
    PART_4,
    {
      d: "M46 52c-12 0-22-8-27-18 1-3 5-2 6 1 0-4 5-4 6 0 1-3 6-2 6 2 3 4 8 7 12 8",
      fill: "accent",
    },
    {
      d: "M66 49c12-1 20-9 24-19-1-3-5-2-6 1 0-4-5-4-6 0-1-3-6-2-6 2-2 4-6 7-10 8",
      fill: "accent",
    },
    { d: "M22 14c0-6 10-6 10-1 0 4-5 4-5 8" },
    { d: "M27 28v.5", width: 4 },
    { d: "M82 6c0-6 10-6 10-1 0 4-5 4-5 8" },
    { d: "M87 20v.5", width: 4 },
  ],
];

export const EMILIA_SEARCH_ART: ArtVariants = [
  [
    { d: BODY, fill: "accent", width: 0, shift: 3 },
    { d: BODY },
    PART_1,
    PART_3,
    PART_4,
    { d: "M83 15A12 12 0 1 1 59 15A12 12 0 1 1 83 15z", fill: "accent" },
    { d: "M74.3 17.1A4.6 7 20 1 1 65.7 13.9A4.6 7 20 1 1 74.3 17.1z", fill: "ink", width: 0 },
    { d: "M64.5 10c2-3 4-4 7-4", width: 2 },
    { d: "M79 24l12 17", width: 5 },
    {
      d: "M59 58c11 0 19-7 26-20 3-5 9-4 9 1 0 5-4 6-3 9-1 5-4 6-7 7-3 7-12 12-25 3z",
      fill: "accent",
    },
    { d: "M69 59c7-2 12-6 16-12", width: 2 },
    { d: "M92 7l4-5M97 17l7-2M30 12l-6-3M29 21l-7 1" },
  ],
  [
    { d: BODY, fill: "accent", width: 0, shift: 3 },
    { d: BODY },
    PART_3,
    PART_4,
    { d: "M53 12A9 9 0 1 1 35 12A9 9 0 1 1 53 12z", fill: "accent" },
    { d: "M76 17A9 9 0 1 1 58 17A9 9 0 1 1 76 17z", fill: "accent" },
    { d: "M52 12c2-2 5-1 7 2" },
    { d: "M46.5 11.5A3.5 3.5 0 1 1 39.5 11.5A3.5 3.5 0 1 1 46.5 11.5z", fill: "ink", width: 0 },
    { d: "M71.5 17.5A3.5 3.5 0 1 1 64.5 17.5A3.5 3.5 0 1 1 71.5 17.5z", fill: "ink", width: 0 },
    { d: "M59 58c10 0 18-8 20-24 0-5-7-7-9-3-2 3 0 5-1 8-2 6-6 9-12 10", fill: "accent" },
    { d: "M46 56c-8-4-13-16-13-30 1-5 7-5 8-1 1 4 0 6 1 9 1 5 3 8 7 11", fill: "accent" },
    { d: "M88 6l4-5M93 16l7-2M22 8l-6-3M21 17l-7 1" },
  ],
  [
    { d: BODY, fill: "accent", width: 0, shift: 3 },
    { d: BODY },
    PART_1,
    PART_2,
    PART_3,
    PART_4,
    { d: "M84 39l24-16 2 36-24-6z", fill: "accent", width: 0 },
    { d: "M87 37l14-10M88 46l18-1M87 54l13 8" },
    { d: "M66 41l14-6 7 4v12l-7 5-14-6z", fill: "accent" },
    { d: "M80 35v21" },
    { d: "M59 58c6 4 14 2 18-6 2-4-2-8-6-6-4 3-7 4-12 3", fill: "accent" },
    PART_6,
  ],
];

/** What a deployment without its own mascot draws. */
export const GENERIC_LOST_ART: ArtVariants = [
  [
    { d: "M60 18a30 30 0 1 1 0 60a30 30 0 1 1 0-60z", fill: "accent", width: 0 },
    { d: "M49 34c0-15 23-15 23-1 0 10-12 10-12 22" },
    { d: "M60 68v.5", width: 4 },
    { d: "M96 14l4-5M102 22l7-2M24 14l-4-5" },
  ],
];
