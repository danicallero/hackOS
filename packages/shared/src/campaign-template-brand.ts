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
const WAVES = "illustrations.gallery1";

/** The bus is not here: hackOS ships it. */
const INFORMATION_DRAWINGS: Record<string, string> = {
  lighthouse: "illustrations.lighthouse",
  compass: "illustrations.compassRose",
  crab: "characters.crab",
  shrimp: "characters.shrimp",
  seagull: "illustrations.seagullWingsUp",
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

/** Over red and navy the logo is the light one. */
const RED_GREETINGS = ["gift", "favourite"];

/** A photo takes the place of the drawing. */
const drawnWithout = (piece: CampaignBrandUse, image: string, slot: string | undefined) =>
  slot && !piece.images.includes(image) ? [slot] : [];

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
  notice: ({ fields }) => [fields.level === "urgent" ? LOGO : NAVY_LOGO],
  design: ({ design }) => (design ? campaignDesignSlots(design) : []),
  sample: () => [],
  sponsor: ({ fields }) => [fields.logoSurface === "dark" ? NAVY_LOGO : LOGO],
  sponsors: ({ fields }) => [fields.logoSurface === "dark" ? LOGO : NAVY_LOGO],
  winners: () => [LOGO],
  activity: () => [NAVY_LOGO],
  meal: () => [LOGO],
  countdown: () => ["characters.emilia", NAVY_LOGO],
  information: (piece) => [
    NAVY_LOGO,
    ...drawnWithout(piece, "photo", INFORMATION_DRAWINGS[piece.fields.illustration?.trim() ?? ""]),
  ],
  "places-left": (piece) => [LOGO, ...drawnWithout(piece, "photo", "characters.emilia")],
  call: () => ["characters.crabLaptop", NAVY_LOGO],
  greeting: ({ fields }) => [
    RED_GREETINGS.includes(fields.drawing?.trim() ?? "") ? LOGO : NAVY_LOGO,
  ],
  mosaic: (piece) => [mosaicLogo(piece)],
  statistics: () => [LOGO],
};

/**
 * #2138: the slots of the edition's brand a piece can be drawn with, so the API sends only those
 * files and says which ones the edition lacks before asking for a render. With long texts a layout
 * can leave one of them out to make room.
 */
export function campaignBrandSlots(templateId: string, piece: CampaignBrandUse): string[] {
  return Object.hasOwn(SLOTS, templateId) ? SLOTS[templateId as CampaignTemplateId](piece) : [];
}
