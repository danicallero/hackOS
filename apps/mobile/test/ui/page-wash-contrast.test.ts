import { ACTIVITY_KINDS } from "@hackos/shared/activity-kinds";
import { backdropStops, HERO_HEIGHT, HERO_TOP, heroPaint } from "@/components/activity-hero";
import { androidPalette } from "./android-palette";
import { BLACK, over, painted, type Rgb, ratio, rgb, WHITE } from "./contrast";

jest.mock("@/lib/api", () => ({ apiFetch: jest.fn() }));

const PAGE_HEIGHT = 800;
/** The hero's mask: whole to 58% of its height, then fading out. */
const MASK = 0.58;

const hue = (value: string) => rgb(`rgb(${value})`);
const blend = (from: Rgb, to: Rgb, share: number) => over(from, to, share);

/** The page under a point of its first screen, wash and hero painted as `ActivityHero` does. */
function groundAt(type: string, dark: boolean, width: number, x: number, y: number): Rgb {
  const [top, middle, bottom] = backdropStops(type, dark).map(rgb);
  const down = y / PAGE_HEIGHT;
  const wash =
    down < 0.55 ? blend(top, middle, down / 0.55) : blend(middle, bottom, (down - 0.55) / 0.45);
  const inHero = (y - HERO_TOP) / HERO_HEIGHT;
  if (inHero >= 1) return wash;
  const { alpha, blobs, sheet } = heroPaint(type, dark);
  const mask = inHero < MASK ? 1 : 1 - (inHero - MASK) / (1 - MASK);
  const sheetHue = blend(hue(sheet.top.rgb), hue(sheet.bottom.rgb), inHero);
  const sheetAlpha = sheet.top.alpha + (sheet.bottom.alpha - sheet.top.alpha) * inHero;
  const hero = [...blobs].reverse().reduce(
    (ground, blob) => {
      const distance = Math.hypot(x - blob.x * width, (inHero - blob.y) * HERO_HEIGHT);
      return over(ground, hue(blob.rgb), alpha * Math.max(0, 1 - distance / blob.reach));
    },
    over(wash, sheetHue, sheetAlpha),
  );
  return over(wash, hero, mask);
}

function* grounds(type: string, dark: boolean) {
  for (const width of [360, 840]) {
    for (let y = 0; y <= PAGE_HEIGHT; y += 20) {
      for (let x = 0; x <= width; x += 40) yield groundAt(type, dark, width, x, y);
    }
  }
}

describe.each([
  "light",
  "dark",
] as const)("Android text on a colour page, %s (H55, #2005)", (scheme) => {
  const dark = scheme === "dark";
  const palette = androidPalette(scheme);
  const symbol = dark ? palette.onBackdropSymbol : "rgba(255, 255, 255, 0.45)";

  it.each(ACTIVITY_KINDS)("reads everywhere on the %s wash", (type) => {
    const lowest = { label: 21, supporting: 21, placeholder: 21, mark: 21 };
    for (const page of grounds(type, dark)) {
      // The large faint symbol drifts behind the text.
      for (const ground of [page, painted(symbol, page)]) {
        const contrast = (color: unknown) => ratio(painted(color, ground), ground);
        lowest.label = Math.min(lowest.label, contrast(palette.label));
        lowest.supporting = Math.min(lowest.supporting, contrast(palette.washSecondaryLabel));
        lowest.placeholder = Math.min(lowest.placeholder, contrast(palette.washPlaceholder));
        lowest.mark = Math.min(lowest.mark, contrast(palette.washTertiaryLabel));
      }
    }
    expect(lowest.label).toBeGreaterThanOrEqual(4.5);
    expect(lowest.supporting).toBeGreaterThanOrEqual(4.5);
    expect(lowest.placeholder).toBeGreaterThanOrEqual(4.5);
    expect(lowest.mark).toBeGreaterThanOrEqual(3);
  });

  it.each(ACTIVITY_KINDS)("reads on the cards of the %s wash, which let it through", (type) => {
    const lowest = { washSecondaryLabel: 21, washPlaceholder: 21, washTertiaryLabel: 21 };
    for (const page of grounds(type, dark)) {
      for (const surface of [palette.washCard, palette.glassCard]) {
        const card = painted(surface, page);
        for (const token of Object.keys(lowest) as (keyof typeof lowest)[]) {
          lowest[token] = Math.min(lowest[token], ratio(painted(palette[token], card), card));
        }
      }
    }
    expect(lowest.washSecondaryLabel).toBeGreaterThanOrEqual(4.5);
    expect(lowest.washPlaceholder).toBeGreaterThanOrEqual(4.5);
    expect(lowest.washTertiaryLabel).toBeGreaterThanOrEqual(3);
  });

  it("is weaker than the label, so the two still differ", () => {
    const page = dark ? BLACK : WHITE;
    const supporting = ratio(painted(palette.washSecondaryLabel, page), page);
    expect(supporting).toBeLessThan(ratio(rgb(String(palette.label)), page) * 0.75);
  });
});
