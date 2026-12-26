import type * as ColorsModule from "@/theme/colors";
import { androidPalette, type Palette, type Scheme } from "./android-palette";
import { ratio, rgb } from "./contrast";

type Token = keyof Palette;

const {
  colors: ios,
  fixedTitle,
  navigationCanvas,
} = jest.requireActual<typeof ColorsModule>("@/theme/colors");

/** Apple's published values for the system colours these pairs use. */
const UIKIT: Record<string, Record<Scheme, string>> = {
  label: { light: "#000000", dark: "#ffffff" },
  systemGroupedBackground: { light: "#f2f2f7", dark: "#000000" },
  secondarySystemGroupedBackground: { light: "#ffffff", dark: "#1c1c1e" },
  tertiarySystemGroupedBackground: { light: "#f2f2f7", dark: "#2c2c2e" },
};

function iosHex(token: Token, scheme: Scheme): string {
  const value: unknown = ios[token];
  if (typeof value === "string") return value;
  const { dynamic, semantic } = value as {
    dynamic?: Record<Scheme, string>;
    semantic?: string[];
  };
  const hex = dynamic?.[scheme] ?? UIKIT[semantic?.[0] ?? ""]?.[scheme];
  if (!hex) throw new Error(`${token} has no published value here: ${JSON.stringify(value)}`);
  return hex;
}

const PAGE: Token[] = ["background", "surface", "elevatedSurface"];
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
  ["onBadge", ["destructiveFill"]],
  ["onBackdropInverse", ["onBackdrop", "onBackdropDestructive"]],
  ["onStage", ["stage", "stageLight", "stageMid"]],
];

describe("fixed colours hold 4.5:1 (H55)", () => {
  for (const scheme of ["light", "dark"] as const) {
    const android = androidPalette(scheme);
    const platforms = {
      ios: (token: Token) => iosHex(token, scheme),
      android: (token: Token) => String(android[token]),
    };
    for (const [platform, hex] of Object.entries(platforms)) {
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

  it("covers every tinted surface", () => {
    const tested = new Set(PAIRS.flatMap(([, grounds]) => grounds));
    const surfaces = Object.keys(ios).filter((token) => /^[a-z]+Surface$/.test(token));
    expect(surfaces.filter((token) => !tested.has(token as Token))).toEqual([]);
  });

  it("bar titles read on the navigation canvas in both schemes", () => {
    for (const scheme of ["light", "dark"] as const) {
      expect(ratio(rgb(fixedTitle[scheme]), rgb(navigationCanvas[scheme]))).toBeGreaterThanOrEqual(
        4.5,
      );
    }
  });
});
