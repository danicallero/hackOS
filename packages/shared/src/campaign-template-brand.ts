import { BRAND_SLOTS } from "@hackos/shared/brand";
import { type CampaignDesign, campaignDesignSlots } from "@hackos/shared/campaign-design";
import { CAMPAIGN_FORMATS, type CampaignFormatId } from "@hackos/shared/campaign-render";
import type { CampaignTemplateId } from "@hackos/shared/campaign-templates";

/** What decides which drawings a template puts in a piece. */
export interface CampaignBrandUse {
  format: CampaignFormatId;
  fields: Readonly<Record<string, string>>;
  /** Names of the images it brings. */
  images: readonly string[];
  design?: CampaignDesign | null;
}

const LOGO = "logos.horizontal-cream";
const NAVY_LOGO = "logos.horizontal-navy";
const GALLERIES = "illustrations.gallery1";

const isFilled = ({ fields }: CampaignBrandUse, name: string) => Boolean(fields[name]?.trim());

function announcementSlots(piece: CampaignBrandUse): string[] {
  if (piece.format === "link-preview") {
    return [
      ...["characters.crabLaptop", "characters.emiliaKick", "characters.shrimp"],
      ...[GALLERIES, "illustrations.seagullWingsUp", "logos.horizontal-navy"],
      "organizer.logoCream",
    ];
  }
  const pointsAtSomething = isFilled(piece, "cta") || isFilled(piece, "qr");
  return [
    ...["characters.emilia", "illustrations.streetlight", LOGO],
    "organizer.logo",
    ...(pointsAtSomething && piece.format !== "story" ? ["characters.shrimp"] : []),
  ];
}

const CRAB = "characters.crabLaptop";
const FRIENDS = ["characters.octopus", "characters.scallop"];
/** Whoever has a place only in the width of a landscape piece. */
const inWidth = ({ format }: CampaignBrandUse, slot: string) => {
  const { width, height } = CAMPAIGN_FORMATS[format];
  return width / height > 1.5 ? [slot] : [];
};
const EMILIA = "characters.emilia";
/** The greetings with the galleries behind. */
const STREET_GREETINGS = ["", "newYear", "gift"];

/** A photo takes the place of the drawing. */
const drawnWithout = (piece: CampaignBrandUse, image: string, slots: readonly string[]) =>
  piece.images.includes(image) ? [] : slots;

/** Who is in each place. The bus is not here: hackOS ships it. */
const INFORMATION_PLACES: Record<string, { logo: string; cast: readonly string[] }> = {
  bus: { logo: LOGO, cast: [] },
  compass: { logo: LOGO, cast: ["illustrations.compassRose", ...FRIENDS] },
  crab: { logo: NAVY_LOGO, cast: ["characters.crab", ...FRIENDS] },
  shrimp: { logo: NAVY_LOGO, cast: ["characters.shrimp", ...FRIENDS] },
  seagull: { logo: NAVY_LOGO, cast: ["illustrations.seagullWingsUp", ...FRIENDS] },
};
const COAST = { logo: NAVY_LOGO, cast: ["illustrations.lighthouse", ...FRIENDS] };

function informationSlots(piece: CampaignBrandUse): string[] {
  if (piece.images.includes("photo")) return [NAVY_LOGO];
  const { logo, cast } = INFORMATION_PLACES[piece.fields.illustration?.trim() ?? ""] ?? COAST;
  return [logo, EMILIA, ...cast];
}

/** A tall tile takes the vertical logo and any other the compact one. */
function mosaicLogo({ format, ...piece }: CampaignBrandUse): string {
  const { width, height } = CAMPAIGN_FORMATS[format];
  const isTall =
    width / height < 0.7 || (format === "square" && !isFilled({ format, ...piece }, "headline"));
  return isTall ? "logos.vertical-navy" : "logos.compact-navy";
}

const SLOTS: Record<CampaignTemplateId, (piece: CampaignBrandUse) => string[]> = {
  announcement: announcementSlots,
  "brand-sheet": () => BRAND_SLOTS.map(({ key }) => key),
  notice: () => [LOGO],
  design: ({ design }) => (design ? campaignDesignSlots(design) : []),
  sample: () => [],
  sponsor: () => ["logos.horizontal-red", GALLERIES, "characters.emiliaKick"],
  sponsors: ({ fields }) => [
    ...[LOGO, "characters.emiliaKick", "illustrations.gallery3"],
    ...["illustrations.windowOpen", "illustrations.windowClosed"],
    ...(fields.levels ? ["illustrations.gallery5", "illustrations.windowSide"] : []),
  ],
  schedule: () => [NAVY_LOGO, EMILIA],
  winners: () => [LOGO],
  activity: () => [LOGO],
  // The dishes are not here: hackOS ships them.
  meal: () => [LOGO, EMILIA, CRAB, ...FRIENDS, "illustrations.streetlight"],
  countdown: (piece) => [LOGO, GALLERIES, EMILIA, ...FRIENDS, ...inWidth(piece, CRAB)],
  information: informationSlots,
  "places-left": (piece) => [
    NAVY_LOGO,
    ...drawnWithout(piece, "photo", [
      ...[EMILIA, CRAB, ...FRIENDS, "characters.shrimp"],
      "illustrations.lighthouse",
    ]),
  ],
  call: (piece) => [
    ...[NAVY_LOGO, EMILIA, CRAB, ...FRIENDS],
    ...inWidth(piece, "characters.shrimp"),
  ],
  greeting: ({ fields }) => [
    LOGO,
    ...(STREET_GREETINGS.includes(fields.drawing?.trim() ?? "") ? [GALLERIES] : []),
  ],
  photo: ({ fields }) => [
    ["yellow", "sky"].includes(fields.color?.trim() ?? "") ? NAVY_LOGO : LOGO,
  ],
  mosaic: (piece) => [mosaicLogo(piece)],
  statistics: () => [LOGO, CRAB, "characters.scallop"],
};

/**
 * #2138: the slots of the brand a piece can be drawn with, so the API sends only those
 * files and says which ones it lacks before asking for a render. With long texts a layout
 * can leave one of them out to make room.
 */
export function campaignBrandSlots(templateId: string, piece: CampaignBrandUse): string[] {
  return Object.hasOwn(SLOTS, templateId) ? SLOTS[templateId as CampaignTemplateId](piece) : [];
}
