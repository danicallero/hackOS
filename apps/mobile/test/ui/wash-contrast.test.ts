import { ACTIVITY_KINDS } from "@hackos/shared/activity-kinds";
import {
  activityTile,
  activityTint,
  backdropStops,
  heroMesh,
  sheetTint,
} from "@/components/activity-hero";
import { SHEET_VEIL } from "@/components/app-sheet";
import { AUTH_DAY, MARK_OPACITY } from "@/components/auth-backdrop";
import { BLUR_INTENSITY } from "@/components/glass-backdrop";
import { colors } from "@/theme/colors";
import { over, type Rgb, ratio, rgb, WHITE } from "./contrast";

jest.mock("@/lib/api", () => ({ apiFetch: jest.fn() }));

const alpha = (color: unknown) => Number(String(color).match(/(?<![\d.])([\d.]+)\)$/)?.[1]);
const CARD = alpha(colors.onBackdropCard);
const SECONDARY = alpha(colors.onBackdropSecondary);
const SYMBOL = alpha(colors.onBackdropSymbol);
const DESTRUCTIVE = rgb(String(colors.onBackdropDestructive));

function weakestText(ground: Rgb) {
  return Math.min(
    ratio(WHITE, ground),
    ratio(over(ground, WHITE, SECONDARY), ground),
    ratio(DESTRUCTIVE, ground),
  );
}

it.each([...ACTIVITY_KINDS])("a white symbol reads on the %s tile (H50, H55)", (type) => {
  for (const color of activityTile(type))
    expect(ratio(WHITE, rgb(color))).toBeGreaterThanOrEqual(3);
});

describe.each([...ACTIVITY_KINDS, "destructive"])("white text on the %s wash (H55)", (type) => {
  const washes = {
    vivid: backdropStops(type, true, false, true),
    rich: backdropStops(type, true, true),
    "the hero over them": heroMesh(type, true).map((hue) => `rgb(${hue})`),
  };
  it.each(Object.entries(washes))("reads on %s, on the page and on a card", (_name, stops) => {
    for (const stop of stops) {
      const page = rgb(stop);
      expect(weakestText(page)).toBeGreaterThanOrEqual(4.5);
      expect(weakestText(over(page, WHITE, CARD))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("reads on a card in front of the large faint symbol (#1948)", () => {
    for (const stop of Object.values(washes).flat()) {
      const symbol = over(rgb(stop), WHITE, SYMBOL);
      expect(weakestText(symbol)).toBeGreaterThanOrEqual(4.5);
      expect(weakestText(over(symbol, WHITE, CARD))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("keeps its hue", () => {
    for (const stop of [...washes.vivid, ...washes.rich]) {
      const channels = rgb(stop);
      expect(1 - Math.min(...channels) / Math.max(...channels)).toBeGreaterThan(0.4);
    }
  });
});

it("white text reads on a sheet's tint, even from a pale photo (H55)", () => {
  for (const tint of [...ACTIVITY_KINDS.map(activityTint), sheetTint("255, 240, 160")]) {
    expect(weakestText(over(rgb(tint), WHITE, CARD))).toBeGreaterThanOrEqual(4.5);
  }
});

it("white text reads on the sign-in card in front of the app's mark (#1948)", () => {
  const washes = [
    { stops: AUTH_DAY, mark: MARK_OPACITY.day },
    { stops: backdropStops("talk", true), mark: MARK_OPACITY.dim },
  ];
  for (const { stops, mark } of washes) {
    for (const stop of stops) {
      const card = over(over(rgb(stop), WHITE, mark), WHITE, CARD);
      expect(weakestText(card)).toBeGreaterThanOrEqual(4.5);
    }
  }
});

it("the large faint symbol still shows on every wash (#1948)", () => {
  for (const type of ACTIVITY_KINDS) {
    for (const stop of backdropStops(type, true, false, true)) {
      const page = rgb(stop);
      expect(ratio(over(page, WHITE, SYMBOL), page)).toBeGreaterThan(1.1);
    }
  }
});

it("white text reads on an Android sheet with a white page blurred under it (H55)", () => {
  const blurred = over(WHITE, [25, 25, 25], 0.69 * (BLUR_INTENSITY / 100));
  for (const tint of ACTIVITY_KINDS.map(activityTint)) {
    const sheet = over(blurred, rgb(tint), SHEET_VEIL);
    expect(weakestText(over(sheet, WHITE, CARD))).toBeGreaterThanOrEqual(4.5);
  }
});
