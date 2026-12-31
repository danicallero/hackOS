import {
  BRAND_SEQUENCES,
  BRAND_SLOTS,
  type BrandGroup,
  type BrandSlot,
} from "@hackos/shared/brand";
import { EMILIA_DRAWINGS } from "@hackos/shared/mascot-art";
import type { BrandAsset, BrandLibrary } from "./library.js";

/** What each edition uploads; its size is the slot's, whatever the size of the file. */
const slotAsset = ({ key, width, height }: BrandSlot): BrandAsset => ({
  source: { from: "brand", slot: key },
  width,
  height,
});

const slotsOf = (group: BrandGroup): Record<string, BrandAsset> =>
  Object.fromEntries(
    BRAND_SLOTS.filter((slot) => slot.group === group && !isInSequence(slot)).map((slot) => [
      slot.name,
      slotAsset(slot),
    ]),
  );

const sequenceOf = (sequence: string): BrandAsset[] =>
  BRAND_SLOTS.filter(({ name }) => name.startsWith(sequence)).map(slotAsset);

const isInSequence = ({ name }: BrandSlot) =>
  Object.keys(BRAND_SEQUENCES).some((sequence) => name.startsWith(sequence));

const repo = (path: string, width: number, height: number): BrandAsset => ({
  source: { from: "repo", path },
  width,
  height,
});

const INTER_LINES = { ascent: 1984 / 2048, descent: 494 / 2048 };
const inter = (weight: number) => ({
  weight,
  source: {
    from: "package" as const,
    specifier: `@fontsource/inter/files/inter-latin-${weight}-normal.woff2`,
  },
});

/**
 * #1420: the HackUDC 2027 library for campaign pieces. The type follows
 * hackudc.com/brand (Arvo for titles only, Inter for the rest). The drawings are slots each edition fills, plus the ones the repo ships.
 */
export const HACKUDC_2027: BrandLibrary = {
  id: "hackudc-2027",
  fonts: {
    display: {
      family: "Arvo",
      ...{ ascent: 1968 / 2048, descent: 506 / 2048 },
      files: [
        {
          weight: 400,
          source: { from: "repo", path: "apps/web/public/fonts/hackudc-2027/arvo-regular.woff2" },
        },
        {
          weight: 700,
          source: { from: "repo", path: "apps/web/public/fonts/hackudc-2027/arvo-bold.woff2" },
        },
      ],
    },
    text: { family: "Inter", ...INTER_LINES, files: [inter(400), inter(600), inter(700)] },
    heavy: { family: "Inter", ...INTER_LINES, files: [inter(800), inter(900)] },
  },
  logos: slotsOf("logos"),
  mark: repo("apps/web/public/icons/brand-mark.svg", 431.4, 378),
  /**
   * In 2027 Emilia is the gull; the scallop, octopus, laptop crab and shrimp are the mascots of
   * 2023 to 2026 (Rosalía, Manuel, Arsenio and Castelao on hackudc.com). Files are trimmed
   * to the drawing, so a box of the declared size holds no empty margin.
   */
  characters: {
    ...slotsOf("characters"),
    emiliaStanding: repo("apps/web/public/errors/emilia-404.png", 310, 720),
  },
  illustrations: {
    ...slotsOf("illustrations"),
    trophy: repo("apps/render/art/trophy.png", 560, 626),
    bus: repo("apps/render/art/bus.png", 1200, 662),
    laptop: repo("apps/render/art/laptop.png", 900, 441),
    burger: repo("apps/render/art/burger.png", 700, 611),
    churros: repo("apps/render/art/churros.png", 900, 630),
    tortilla: repo("apps/render/art/tortilla.png", 900, 483),
  },
  /**
   * Emilia wearing the lit V16 beacon, from the "few places left" notice of hackudc.com: one
   * turn of the light, starting at the darkest drawing. They keep the light around her, so
   * these are not trimmed.
   */
  sequences: {
    emiliaBeacon: sequenceOf("emiliaBeacon"),
  },
  flat: EMILIA_DRAWINGS,
  /**
   * GPUL, which organizes, and the MLH 2027 season badge, both from hackudc.com. The logos of the
   * collaborators come with each piece (#2207).
   * `gpulCream` is the mark on the laptop of the published share images.
   */
  partners: slotsOf("partners"),
};
