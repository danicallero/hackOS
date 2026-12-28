import type { FillToken } from "@/theme";
import { colors as ios } from "@/theme/colors";
import { androidPalette, type Palette } from "./android-palette";
import { ratio, rgb } from "./contrast";
import { iosColor } from "./ios-palette";

type Token = keyof Palette;

const PAGE: Token[] = ["background", "surface", "elevatedSurface"];
const FILLS: FillToken[] = [
  "accentFill",
  "successFill",
  "warningFill",
  "destructiveFill",
  "purpleFill",
  "neutralFill",
];
/** For symbols and lines, never text: 3:1. */
const MARKS: Token[] = ["accent", "success", "warning", "destructive", "purple", "gold"];
const PAIRS: [text: Token, grounds: Token[]][] = [
  ["label", PAGE],
  ["interactiveText", PAGE],
  ["successText", PAGE],
  ["warningText", PAGE],
  ["destructiveText", PAGE],
  ["onElevatedSurface", PAGE],
  ["onAccentSurface", ["accentSurface"]],
  ["onSuccessSurface", ["successSurface"]],
  ["onWarningSurface", ["warningSurface"]],
  ["onDestructiveSurface", ["destructiveSurface"]],
  ["onPurpleSurface", ["purpleSurface"]],
  ["onGoldSurface", ["goldSurface"]],
  ["primaryActionText", ["primaryAction"]],
  ["onBadge", FILLS],
  ["onBackdropInverse", ["onBackdrop", "onBackdropDestructive"]],
  ["onStage", ["stage", "stageLight", "stageMid"]],
];

describe("fixed colours hold 4.5:1 (H55)", () => {
  for (const scheme of ["light", "dark"] as const) {
    const android = androidPalette(scheme);
    const platforms = {
      ios: (token: Token) => iosColor(token, scheme),
      android: (token: Token) => String(android[token]),
    };
    for (const [platform, hex] of Object.entries(platforms)) {
      it.each(
        MARKS.flatMap((mark) => PAGE.map((ground) => [mark, ground] as const)),
      )(`the mark %s on %s, ${platform} ${scheme}`, (mark, ground) => {
        expect(ratio(rgb(hex(mark)), rgb(hex(ground)))).toBeGreaterThanOrEqual(3);
      });
      it.each(
        PAIRS.flatMap(([text, grounds]) => grounds.map((ground) => [text, ground] as const)),
      )(`%s on %s, ${platform} ${scheme}`, (text, ground) => {
        expect(ratio(rgb(hex(text)), rgb(hex(ground)))).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  // iOS keeps Apple's own greys (#1948).
  for (const scheme of ["light", "dark"] as const) {
    const android = androidPalette(scheme);
    const contrast = (token: Token, ground: Token) =>
      ratio(rgb(String(android[token])), rgb(String(android[ground])));
    it.each(PAGE)(`the greys of Android on %s, ${scheme} (#2005)`, (ground) => {
      expect(contrast("secondaryLabel", ground)).toBeGreaterThanOrEqual(4.5);
      expect(contrast("placeholder", ground)).toBeGreaterThanOrEqual(4.5);
      expect(contrast("tertiaryLabel", ground)).toBeGreaterThanOrEqual(3);
    });
  }

  it("covers every tinted surface and fill", () => {
    const tested = new Set(PAIRS.flatMap(([, grounds]) => grounds));
    const surfaces = Object.keys(ios).filter((token) => /^[a-z]+(Surface|Fill)$/.test(token));
    expect(surfaces.filter((token) => !tested.has(token as Token))).toEqual([]);
  });
});
