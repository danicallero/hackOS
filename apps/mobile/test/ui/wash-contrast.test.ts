import { ACTIVITY_KINDS } from "@hackos/shared/activity-kinds";
import { activityTint, backdropStops, heroMesh, sheetTint } from "@/components/activity-hero";
import { colors } from "@/theme/colors";
import { over, type Rgb, ratio, rgb, WHITE } from "./contrast";

jest.mock("@/lib/api", () => ({ apiFetch: jest.fn() }));

const alpha = (color: unknown) => Number(String(color).match(/([\d.]+)\)$/)?.[1]);
const CARD = alpha(colors.onBackdropCard);
const SECONDARY = alpha(colors.onBackdropSecondary);
const DESTRUCTIVE = rgb(String(colors.onBackdropDestructive));

function weakestText(ground: Rgb) {
  return Math.min(
    ratio(WHITE, ground),
    ratio(over(ground, WHITE, SECONDARY), ground),
    ratio(DESTRUCTIVE, ground),
  );
}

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
