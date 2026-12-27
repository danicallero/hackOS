import { Color } from "expo-router";
import { Appearance, type ColorValue, DynamicColorIOS, Platform } from "react-native";

function iosDynamic(light: string, dark: string) {
  return process.env.EXPO_OS === "ios" ? DynamicColorIOS({ light, dark }) : light;
}

// Glass fallbacks need fixed surfaces for their explicit light/dark variants,
// independent of the device scheme: a forced-dark panel on a light device must
// not become a pale surface behind white labels.
const glassLightSurface = "#ffffff";
const glassDarkSurface = "#1e1e20";

/**
 * Fixed light/dark pairs rather than Material You (`Color.android.dynamic.*`): its neutral
 * roles barely contrast (grouped cards vanish into the page), and each token resolves when
 * read, so a module-scope read could mix both palettes in one frame.
 */
function schemeHex(light: string, dark: string) {
  return Appearance.getColorScheme() === "dark" ? dark : light;
}

/** H55: navigation requires string colors; these match the semantic page canvas. */
export const navigationCanvas = { light: "#f2f2f7", dark: "#000000" } as const;

interface ColorSpec {
  ios: () => ColorValue;
  android: () => ColorValue;
}

function pair(light: string, dark: string): ColorSpec {
  return { ios: () => iosDynamic(light, dark), android: () => schemeHex(light, dark) };
}

/**
 * State colours for text: the system hues stop at 2.0 to 4.0:1 on white and on their own tint.
 * `test/ui/fixed-colors-contrast.test.ts` holds every pair at 4.5:1.
 */
const STATE_TEXT = {
  interactive: pair("#0057b8", "#78b7ff"),
  success: pair("#1e6e32", "#30d158"),
  warning: pair("#a14a00", "#ff9f0a"),
  destructive: pair("#c20012", "#ff6961"),
  purple: pair("#7d2fa6", "#cf8bf7"),
};

/**
 * Android entries are resolved per access against the current scheme (memoized per scheme):
 * unlike UIKit's dynamic colors they cannot re-resolve themselves, and reading them at module
 * load froze the launch palette.
 *
 * `on…Surface` tokens are the foreground for the matching `…Surface` background and `…Text` the
 * same colour on the plain page. The base tone (`success`, `accent`…) is for marks and fills only.
 */
const SPECS = {
  label: {
    ios: () => Color.ios.label,
    android: () => schemeHex("#000000", "#ffffff"),
  },
  /** Readable supporting text; UIKit adapts this semantic role for Increase Contrast. (#1167) */
  secondaryLabel: {
    ios: () => Color.ios.secondaryLabel,
    android: () => schemeHex("#6c6c70", "#98989e"),
  },
  /** Disabled content and marks, never text to read. On Android it holds 3:1 on the page. (#1167, #2005) */
  tertiaryLabel: {
    ios: () => Color.ios.tertiaryLabel,
    android: () => schemeHex("#86868b", "#7c7c80"),
  },
  /** iOS keeps Apple's own grey. (#1948, #2005) */
  placeholder: {
    ios: () => Color.ios.tertiaryLabel,
    android: () => schemeHex("#6c6c70", "#98989e"),
  },
  /**
   * The greys of a page with a category wash. On Android they are see-through, so they darken with
   * the colour under them; `test/ui/page-wash-contrast.test.ts` holds them on every category. (#2005)
   */
  washSecondaryLabel: {
    ios: () => Color.ios.secondaryLabel,
    android: () => schemeHex("rgba(0, 0, 0, 0.74)", "rgba(255, 255, 255, 0.84)"),
  },
  washTertiaryLabel: {
    ios: () => Color.ios.tertiaryLabel,
    android: () => schemeHex("rgba(0, 0, 0, 0.58)", "rgba(255, 255, 255, 0.58)"),
  },
  washPlaceholder: {
    ios: () => Color.ios.tertiaryLabel,
    android: () => schemeHex("rgba(0, 0, 0, 0.74)", "rgba(255, 255, 255, 0.84)"),
  },
  background: {
    ios: () => Color.ios.systemGroupedBackground,
    android: () => schemeHex(navigationCanvas.light, navigationCanvas.dark),
  },
  surface: {
    ios: () => Color.ios.secondarySystemGroupedBackground,
    android: () => schemeHex("#ffffff", "#1c1c1e"),
  },
  elevatedSurface: {
    ios: () => Color.ios.tertiarySystemGroupedBackground,
    android: () => schemeHex("#f2f2f7", "#2c2c2e"),
  },
  onElevatedSurface: pair("#5f5f64", "#aeaeb2"),
  separator: {
    ios: () => Color.ios.separator,
    android: () => schemeHex("#c6c6c8", "#38383a"),
  },
  /** Cards on a page with a wash let its colour through. (H55) */
  washCard: {
    ios: () => iosDynamic("rgba(255, 255, 255, 0.78)", "rgba(255, 255, 255, 0.11)"),
    android: () => schemeHex("rgba(255, 255, 255, 0.78)", "rgba(255, 255, 255, 0.11)"),
  },
  /** Card over a tinted page: near-white in light so text keeps its contrast, a faint lift in dark. */
  glassCard: {
    ios: () => iosDynamic("rgba(255, 255, 255, 0.74)", "rgba(255, 255, 255, 0.13)"),
    android: () => schemeHex("rgba(255, 255, 255, 0.74)", "rgba(255, 255, 255, 0.13)"),
  },
  /** White ink and a faint card for a form on a dark painted backdrop, in either appearance. */
  onBackdrop: { ios: () => "#ffffff", android: () => "#ffffff" },
  /** One step off `onBackdrop`, so it never equals it: `InkTextInput` says why. */
  onBackdropMultilineCursor: { ios: () => "#fffffe", android: () => "#fffffe" },
  onBackdropSecondary: {
    ios: () => "rgba(255, 255, 255, 0.84)",
    android: () => "rgba(255, 255, 255, 0.84)",
  },
  /**
   * The large faint symbol of a dark wash. A card in front of it is lighter by as much, so with
   * `onBackdropSecondary` it decides that card's contrast (`test/ui/wash-contrast.test.ts`).
   */
  onBackdropSymbol: {
    ios: () => "rgba(255, 255, 255, 0.07)",
    android: () => "rgba(255, 255, 255, 0.07)",
  },
  onBackdropTertiary: {
    ios: () => "rgba(255, 255, 255, 0.5)",
    android: () => "rgba(255, 255, 255, 0.5)",
  },
  onBackdropSeparator: {
    ios: () => "rgba(255, 255, 255, 0.18)",
    android: () => "rgba(255, 255, 255, 0.18)",
  },
  /** The off track of a switch on the dark backdrop, where the system's own disappears. */
  onBackdropTrack: {
    ios: () => "rgba(255, 255, 255, 0.28)",
    android: () => "rgba(255, 255, 255, 0.28)",
  },
  /** Text on a solid white button over the backdrop. */
  onBackdropInverse: { ios: () => "#111111", android: () => "#111111" },
  onBackdropCard: {
    ios: () => "rgba(255, 255, 255, 0.11)",
    android: () => "rgba(255, 255, 255, 0.11)",
  },
  /** A field sunk into the backdrop: dark enough for white characters on any wash, red included. */
  onBackdropWell: {
    ios: () => "rgba(0, 0, 0, 0.26)",
    android: () => "rgba(0, 0, 0, 0.26)",
  },
  /** Fill of a quiet button: translucent, so it shows on the page, on a card and on a light wash. */
  quietAction: {
    ios: () => Color.ios.tertiarySystemFill,
    android: () => schemeHex("rgba(118, 118, 128, 0.12)", "rgba(118, 118, 128, 0.24)"),
  },
  /** Pointer hover wash for `row` controls (iPad/Mac pointer, Android mouse). */
  hover: {
    ios: () => Color.ios.quaternarySystemFill,
    android: () => schemeHex("rgba(120, 120, 128, 0.12)", "rgba(120, 120, 128, 0.24)"),
  },
  accent: {
    ios: () => Color.ios.systemBlue,
    android: () => schemeHex("#007aff", "#0a84ff"),
  },
  accentText: {
    ios: () => "#ffffff",
    android: () => schemeHex("#ffffff", "#ffffff"),
  },
  primaryAction: {
    ios: () => iosDynamic("#0057b8", "#78b7ff"),
    android: () => schemeHex("#0057b8", "#78b7ff"),
  },
  primaryActionText: {
    ios: () => iosDynamic("#ffffff", "#001a33"),
    android: () => schemeHex("#ffffff", "#001a33"),
  },
  interactiveText: STATE_TEXT.interactive,
  accentSurface: {
    ios: () => iosDynamic("#e8f2ff", "#102a43"),
    android: () => schemeHex("#e8f2ff", "#102a43"),
  },
  onAccentSurface: STATE_TEXT.interactive,
  success: {
    ios: () => Color.ios.systemGreen,
    android: () => schemeHex("#248a3d", "#30d158"),
  },
  successText: STATE_TEXT.success,
  warningText: STATE_TEXT.warning,
  destructiveText: STATE_TEXT.destructive,
  successSurface: {
    ios: () => iosDynamic("#e8f7ed", "#10351c"),
    android: () => schemeHex("#e8f7ed", "#10351c"),
  },
  onSuccessSurface: STATE_TEXT.success,
  warning: {
    ios: () => Color.ios.systemOrange,
    android: () => schemeHex("#c25d00", "#ff9f0a"),
  },
  warningSurface: {
    ios: () => iosDynamic("#fff3e0", "#3b260c"),
    android: () => schemeHex("#fff3e0", "#3b260c"),
  },
  onWarningSurface: STATE_TEXT.warning,
  destructive: {
    ios: () => Color.ios.systemRed,
    android: () => schemeHex("#d70015", "#ff453a"),
  },
  /** Destructive text that stays readable on a painted backdrop. */
  onBackdropDestructive: { ios: () => "#ffd9d6", android: () => "#ffd9d6" },
  /** A solid red that carries white text, over any backdrop. */
  destructiveFill: { ios: () => "#d70015", android: () => "#d70015" },
  /** The error toast's glass tint: red enough for white text, clear enough to stay glass. */
  destructiveGlassTint: {
    ios: () => "rgba(215, 0, 21, 0.62)",
    android: () => "#d70015",
  },
  destructiveSurface: {
    ios: () => iosDynamic("#fff0f0", "#3a1114"),
    android: () => schemeHex("#fff0f0", "#3a1114"),
  },
  onDestructiveSurface: STATE_TEXT.destructive,
  gold: {
    ios: () => iosDynamic("#d99a00", "#ffd60a"),
    android: () => schemeHex("#d99a00", "#ffd60a"),
  },
  goldSurface: {
    ios: () => iosDynamic("#fff8d6", "#332a05"),
    android: () => schemeHex("#fff8d6", "#332a05"),
  },
  onGoldSurface: {
    ios: () => iosDynamic("#8a6100", "#ffd60a"),
    android: () => schemeHex("#8a6100", "#ffd60a"),
  },
  purple: {
    ios: () => Color.ios.systemPurple,
    android: () => schemeHex("#af52de", "#bf5af2"),
  },
  purpleSurface: {
    ios: () => iosDynamic("#f5ebff", "#2b1a3d"),
    android: () => schemeHex("#f5ebff", "#2b1a3d"),
  },
  onPurpleSurface: STATE_TEXT.purple,
  /** Settings-style icon tile behind a white glyph (profile link networks, #934). */
  iconTile: {
    ios: () => Color.ios.systemGray,
    android: () => schemeHex("#8e8e93", "#8e8e93"),
  },
  onIconTile: {
    // Fixed white: the tile is gray in both appearances.
    ios: () => "#ffffff",
    android: () => schemeHex("#ffffff", "#ffffff"),
  },
  /** Text on the dark foot of a photo: white in both appearances. */
  onPhoto: {
    ios: () => "#ffffff",
    android: () => schemeHex("#ffffff", "#ffffff"),
  },
  /** Count/alert badge label on a filled red or orange badge: white in both appearances. */
  onBadge: {
    ios: () => "#ffffff",
    android: () => schemeHex("#ffffff", "#ffffff"),
  },
} satisfies Record<string, ColorSpec>;

type Palette = { [K in keyof typeof SPECS]: ColorValue } & {
  transparent: string;
  invisibleHitTarget: string;
  controlShadow: string;
  scrim: string;
  coachScrim: string;
  qrBackground: string;
  /** The wallet's dark stage and the white pass on it, fixed in both appearances (H28). */
  stage: string;
  stageLight: string;
  stageMid: string;
  stageSelection: string;
  onStage: string;
  passInk: string;
  passMutedInk: string;
  onLogoPlate: string;
  /** The camera cutout's black that a profile photo is drawn into, and the photo viewer's ground (H55). */
  cutout: string;
  /** The ground behind a live camera preview, black in both appearances. */
  cameraGround: string;
  /** Native drop shadows stay black in both appearances. */
  shadow: string;
  glassLightSurface: string;
  glassDarkSurface: string;
  /** Over a live blur on Android: thick enough for a label on any page behind it. */
  glassLightVeil: string;
  glassDarkVeil: string;
  glassLightThickVeil: string;
  glassDarkThickVeil: string;
  glassLightSheen: string;
  glassDarkSheen: string;
  glassLightRim: string;
  glassDarkRim: string;
  glassShadow: string;
};

const androidCache = new Map<string, ColorValue>();
let androidScheme = Appearance.getColorScheme();

function resolveAndroid(name: keyof typeof SPECS, spec: ColorSpec): ColorValue {
  const scheme = Appearance.getColorScheme();
  if (scheme !== androidScheme) {
    androidScheme = scheme;
    androidCache.clear();
  }
  const cached = androidCache.get(name);
  if (cached !== undefined) return cached;
  const value = spec.android();
  androidCache.set(name, value);
  return value;
}

function buildPalette(): Palette {
  const palette = {
    transparent: "transparent",
    invisibleHitTarget: "rgba(0, 0, 0, 0.001)",
    controlShadow: "0 1px 2px rgba(0, 0, 0, 0.14)",
    scrim: "rgba(0, 0, 0, 0.4)",
    coachScrim: "rgba(0, 0, 0, 0.64)",
    qrBackground: "#ffffff",
    stage: "#121214",
    stageLight: "#3a3a3d",
    stageMid: "#222224",
    stageSelection: "rgba(255,255,255,0.18)",
    onStage: "#ffffff",
    /** What stands in for a logo on its plate, white in both appearances. */
    onLogoPlate: "#6c6c70",
    passInk: "#000000",
    passMutedInk: "#6c6c70",
    cutout: "#000000",
    cameraGround: "#000000",
    shadow: "#000000",
    glassLightSurface,
    glassDarkSurface,
    glassLightVeil: "rgba(255, 255, 255, 0.4)",
    glassDarkVeil: "rgba(30, 30, 32, 0.6)",
    glassLightThickVeil: "rgba(250, 250, 252, 0.72)",
    glassDarkThickVeil: "rgba(38, 38, 40, 0.78)",
    glassLightRim: "rgba(255, 255, 255, 0.8)",
    glassDarkRim: "rgba(255, 255, 255, 0.16)",
    glassShadow: "0 0 1px rgba(0, 0, 0, 0.18), 0 4px 16px rgba(0, 0, 0, 0.12)",
    glassLightSheen: "linear-gradient(to bottom, rgba(255, 255, 255, 0.4), rgba(255, 255, 255, 0))",
    glassDarkSheen: "linear-gradient(to bottom, rgba(255, 255, 255, 0.08), rgba(255, 255, 255, 0))",
  } as Palette;

  for (const [name, spec] of Object.entries(SPECS) as [keyof typeof SPECS, ColorSpec][]) {
    if (Platform.OS === "android") {
      Object.defineProperty(palette, name, {
        enumerable: true,
        get: () => resolveAndroid(name, spec),
      });
      continue;
    }
    Object.defineProperty(palette, name, {
      enumerable: true,
      value: spec.ios(),
    });
  }
  return palette;
}

export const colors = buildPalette();
