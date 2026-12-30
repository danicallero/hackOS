import { BRAND_SEQUENCES, BRAND_SLOTS } from "@hackos/shared/brand";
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
const WAVES = "illustrations.gallery1";

const NAVY_LOGO = "logos.horizontal-navy";

const isWide = (format: CampaignFormatId) => {
  const { width, height } = CAMPAIGN_FORMATS[format];
  return width / height > 1.5;
};

/** Over the navy of the night and the red, the logo is the light one. */
export const isDarkGreeting = (drawing: string) => ["newYear", "party", "gift"].includes(drawing);

const NOTICE_CHARACTERS: Record<string, string> = {
  info: "characters.emilia",
  change: "characters.emiliaWave",
  urgent: "characters.crab",
};

/** The bus is not here: hackOS ships it. */
const INFORMATION_DRAWINGS: Record<string, string> = {
  lighthouse: "illustrations.lighthouse",
  compass: "illustrations.compassRose",
  crab: "characters.crab",
  shrimp: "characters.shrimp",
  seagull: "illustrations.seagullWingsUp",
};

const GULL = ["illustrations.seagullWingsUp", "illustrations.seagullWingsDown"];

const BEACON = Array.from(
  { length: BRAND_SEQUENCES.emiliaBeacon },
  (_, index) => `characters.emiliaBeacon${index + 1}`,
);

/** A tall tile takes the vertical logo and any other the compact one. */
const mosaicLogo = (format: CampaignFormatId, hasHeadline: boolean) => {
  const { width, height } = CAMPAIGN_FORMATS[format];
  const isTall = width / height < 0.7 || (format === "square" && !hasHeadline);
  return isTall ? "logos.vertical-navy" : "logos.compact-navy";
};

const isFilled = ({ fields }: CampaignBrandUse, name: string) => Boolean(fields[name]?.trim());

function announcementSlots(piece: CampaignBrandUse): string[] {
  if (piece.format === "link-preview") {
    return [
      ...["characters.crabLaptop", "characters.emiliaKick", "characters.shrimp"],
      ...[WAVES, "illustrations.seagullWingsUp", "logos.horizontal-navy"],
      ...["partners.gpulCream", "partners.mlh"],
    ];
  }
  const pointsAtSomething = isFilled(piece, "cta") || isFilled(piece, "qr");
  return [
    ...["characters.emilia", "illustrations.streetlight", LOGO],
    ...["partners.gpul", "partners.mlh"],
    ...(pointsAtSomething && piece.format !== "story" ? ["characters.shrimp"] : []),
  ];
}

function activitySlots(piece: CampaignBrandUse): string[] {
  const hasPerson =
    piece.images.includes("photo") || isFilled(piece, "speaker") || isFilled(piece, "role");
  return [
    ...["illustrations.gallery2", LOGO],
    ...(piece.format === "square" ? [] : GULL),
    ...(hasPerson ? [] : ["characters.octopus", "characters.scallop"]),
  ];
}

/** Beside a photo there is a drawing only when the piece asks for one. */
function informationSlots(piece: CampaignBrandUse): string[] {
  const isDrawn = !piece.images.includes("photo") || isFilled(piece, "illustration");
  const drawing = INFORMATION_DRAWINGS[piece.fields.illustration?.trim() || "lighthouse"];
  return [WAVES, LOGO, ...(isDrawn && drawing ? [drawing] : [])];
}

const SLOTS: Record<CampaignTemplateId, (piece: CampaignBrandUse) => string[]> = {
  announcement: announcementSlots,
  "brand-sheet": () => BRAND_SLOTS.map(({ key }) => key),
  notice: ({ fields }) => {
    const character = NOTICE_CHARACTERS[fields.level ?? ""];
    return [WAVES, "illustrations.streetlight", LOGO, ...(character ? [character] : [])];
  },
  design: ({ design }) => (design ? campaignDesignSlots(design) : []),
  sample: () => [],
  sponsor: () => [
    ...["characters.crabLaptop", "characters.octopus", "characters.scallop"],
    ...[WAVES, LOGO],
  ],
  sponsors: () => ["characters.emiliaWave", WAVES, LOGO],
  winners: () => [WAVES, LOGO],
  activity: activitySlots,
  meal: () => ["illustrations.gallery2", LOGO],
  countdown: () => [...["illustrations.cloud", "illustrations.lighthouse", LOGO], ...GULL],
  information: informationSlots,
  "places-left": () => BEACON,
  call: ({ format }) => [
    ...["characters.emiliaKick", NAVY_LOGO],
    isWide(format) ? "illustrations.gallery2" : WAVES,
  ],
  greeting: ({ fields }) => [
    WAVES,
    isDarkGreeting(fields.drawing?.trim() || "newYear") ? LOGO : NAVY_LOGO,
  ],
  mosaic: ({ format, fields }) => [mosaicLogo(format, Boolean(fields.headline?.trim()))],
  statistics: ({ format }) => [NAVY_LOGO, ...(isWide(format) ? [] : [WAVES])],
};

/**
 * #2138: the slots of the edition's brand a piece can be drawn with, so the API sends only those
 * files and says which ones the edition lacks before asking for a render. With long texts a layout
 * can leave one of them out to make room.
 */
export function campaignBrandSlots(templateId: string, piece: CampaignBrandUse): string[] {
  return Object.hasOwn(SLOTS, templateId) ? SLOTS[templateId as CampaignTemplateId](piece) : [];
}
