/**
 * Illustration for the auth screens and the error pages. A deployment rebrands
 * them by pointing these entries at its own files under `public/`, or sets
 * `BRAND_ARTWORK` to `null` for none; the palette itself lives in
 * `styles/theme.css`. See docs/DESIGN.md § Branding a deployment.
 */
interface Art {
  src: string;
  width: number;
  height: number;
}

export interface BrandArtwork {
  /** Soft shape behind the mascot on the error pages. */
  cloud: Art;
  /** Standing figure with a transparent background (error pages). */
  mascot: Art;
  /** Two wing positions of a flying figure; the auth card perches it on its corner. */
  flyer: { up: Art; down: Art };
  /** A tall landmark standing beside the auth card on wide screens. */
  landmark: Art;
}

export const BRAND_ARTWORK: BrandArtwork | null = {
  cloud: { src: "/errors/nube.png", width: 900, height: 457 },
  mascot: { src: "/errors/emilia-404.png", width: 310, height: 720 },
  flyer: {
    up: { src: "/brand/gaviota-alas-arriba.svg", width: 430, height: 395 },
    down: { src: "/brand/gaviota-alas-abajo.svg", width: 430, height: 395 },
  },
  landmark: { src: "/brand/farola.svg", width: 706, height: 742 },
};
