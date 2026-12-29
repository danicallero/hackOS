import { BRAND_LOGO_COLORS, BRAND_LOGO_LAYOUTS, type BrandPlace } from "@hackos/shared/brand";
import type { MessageKey, Translate } from "@/lib/i18n";

const LAYOUTS = {
  horizontal: "brandLogoHorizontal",
  compact: "brandLogoCompact",
  vertical: "brandLogoVertical",
} as const satisfies Record<(typeof BRAND_LOGO_LAYOUTS)[number], MessageKey>;

const COLORS = {
  navy: "brandLogoNavy",
  cream: "brandLogoCream",
  blue: "brandLogoBlue",
  red: "brandLogoRed",
  black: "brandLogoBlack",
} as const satisfies Record<(typeof BRAND_LOGO_COLORS)[number], MessageKey>;

const NAMES: Record<string, MessageKey> = {
  "fonts.title": "brandFontTitle",
  "fonts.textRegular": "brandFontTextRegular",
  "fonts.textSemibold": "brandFontTextSemibold",
  "fonts.textBold": "brandFontTextBold",
  "fonts.textExtrabold": "brandFontTextExtrabold",
  "fonts.textBlack": "brandFontTextBlack",
  "characters.emilia": "brandEmilia",
  "characters.emiliaKick": "brandEmiliaKick",
  "characters.emiliaWave": "brandEmiliaWave",
  "characters.crab": "brandCrab",
  "characters.crabLaptop": "brandCrabLaptop",
  "characters.shrimp": "brandShrimp",
  "characters.scallop": "brandScallop",
  "characters.octopus": "brandOctopus",
  "illustrations.cloud": "brandCloud",
  "illustrations.lighthouse": "brandLighthouse",
  "illustrations.streetlight": "brandStreetlight",
  "illustrations.seagullWingsUp": "brandSeagullWingsUp",
  "illustrations.seagullWingsDown": "brandSeagullWingsDown",
  "illustrations.compassRose": "brandCompassRose",
  "partners.gpul": "brandGpul",
  "partners.gpulCream": "brandGpulCream",
  "partners.udc": "brandUdc",
  "partners.amtega": "brandAmtega",
  "partners.mlh": "brandMlh",
};

/** Drawings that differ only in their number. */
const NUMBERED: Record<string, MessageKey> = {
  "characters.emiliaBeacon": "brandEmiliaBeacon",
  "illustrations.gallery": "brandGallery",
};

/** What a person calls a slot. */
export function brandSlotName({ key, group, name }: BrandPlace, t: Translate): string {
  if (group === "logos") {
    const layout = BRAND_LOGO_LAYOUTS.find((candidate) => name.startsWith(`${candidate}-`));
    const color = BRAND_LOGO_COLORS.find((candidate) => name.endsWith(`-${candidate}`));
    if (layout && color) return t(LAYOUTS[layout], { color: t(COLORS[color]) });
  }
  const own = NAMES[key];
  if (own) return t(own);
  const [, stem = "", number = ""] = /^(.*?)(\d+)$/.exec(key) ?? [];
  const numbered = NUMBERED[stem];
  return numbered ? t(numbered, { number }) : name;
}
