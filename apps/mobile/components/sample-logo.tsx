import { SAMPLE_LOGO_SIDE } from "@hackos/shared/mascot-art";
import { SvgXml } from "react-native-svg";
import { BRAND_ARTWORK } from "@/lib/brand-artwork";
import { colors } from "@/theme";
import { artFill } from "@/theme/art-fill";

/** The part of the tile a logo fills, as the margin of `Logo` leaves it. */
const FILL = 0.82;

/** #935: the logo of a made-up company, or none where the deployment has no mascot. */
export function sampleLogo(index: number, tile: number) {
  const logo = BRAND_ARTWORK?.sampleLogos[index];
  if (!logo) return undefined;
  const markup = logo.markup
    .replaceAll("var(--muted)", logo.shade)
    .replaceAll("var(--background)", String(colors.accentText));
  return (
    <SvgXml
      color={artFill.light.ink}
      height={tile * FILL}
      width={tile * FILL}
      xml={`<svg viewBox="0 0 ${SAMPLE_LOGO_SIDE} ${SAMPLE_LOGO_SIDE}" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${markup}</svg>`}
    />
  );
}
