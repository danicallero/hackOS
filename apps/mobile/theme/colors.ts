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
 * Android renders the same palette iOS does, as an explicit light/dark pair.
 *
 * Material You (`Color.android.dynamic.*`) was tried first and is not a fit:
 * its neutral roles are lavender-tinted with almost no contrast between
 * `surface` and `surfaceContainer` (grouped cards vanished into the page), its
 * `*Container` roles are nothing like this app's tinted banner surfaces, and
 * because each token is a native call resolved when it is *read*, screens that
 * froze a token at module scope could end up mixing a light and a dark palette
 * in one frame. Fixed pairs make Android look like iOS and resolve from one
 * source of truth: the current scheme.
 */
function schemeHex(light: string, dark: string) {
  return Appearance.getColorScheme() === "dark" ? dark : light;
}

/** H55: navigation requires string colors; these match the semantic page canvas. */
export const navigationCanvas = { light: "#f2f2f7", dark: "#000000" } as const;

/** A native bar item's title: resolved per scheme because UIKit flips a dynamic label with what scrolls behind it. */
export const fixedTitle = { light: "#000000", dark: "#ffffff" } as const;

interface ColorSpec {
  ios: () => ColorValue;
  android: () => ColorValue;
  web: ColorValue;
}

/**
 * Platform semantic tokens: UIKit on iOS, the matching fixed pair on Android,
 * fixed fallbacks on web. Android entries are thunks so `colors` can resolve
 * them per access against the *current* scheme (memoized per scheme below) —
 * UIKit's dynamic colors re-resolve themselves, Android's cannot, and reading
 * them once at module load froze the palette to whatever scheme the app
 * launched in.
 *
 * `on…Surface` tokens are the foreground for the matching tinted `…Surface`
 * background (banner, pill, filled button); the base tone is for a tinted
 * mark on the ordinary page background.
 */
const SPECS = {
  label: {
    ios: () => Color.ios.label,
    android: () => schemeHex("#000000", "#ffffff"),
    web: "#171717",
  },
  /** Readable supporting text; UIKit adapts this semantic role for Increase Contrast. (#1167) */
  secondaryLabel: {
    ios: () => Color.ios.secondaryLabel,
    android: () => schemeHex("#6c6c70", "#98989e"),
    web: "#5f6368",
  },
  /** Placeholders, disabled content and non-text decoration only. (#1167) */
  tertiaryLabel: {
    ios: () => Color.ios.tertiaryLabel,
    android: () => schemeHex("#b1b1b6", "#6d6d72"),
    web: "#7c7c80",
  },
  background: {
    ios: () => Color.ios.systemGroupedBackground,
    android: () => schemeHex(navigationCanvas.light, navigationCanvas.dark),
    web: "#f5f5f7",
  },
  surface: {
    ios: () => Color.ios.secondarySystemGroupedBackground,
    android: () => schemeHex("#ffffff", "#1c1c1e"),
    web: "#ffffff",
  },
  elevatedSurface: {
    ios: () => Color.ios.tertiarySystemGroupedBackground,
    android: () => schemeHex("#f2f2f7", "#2c2c2e"),
    web: "#ffffff",
  },
  separator: {
    ios: () => Color.ios.separator,
    android: () => schemeHex("#c6c6c8", "#38383a"),
    web: "#d1d1d6",
  },
  /** Card over a tinted page: near-white in light so text keeps its contrast, a faint lift in dark. */
  glassCard: {
    ios: () => iosDynamic("rgba(255, 255, 255, 0.74)", "rgba(255, 255, 255, 0.13)"),
    android: () => schemeHex("#ffffff", "#1c1c1e"),
    web: "#ffffff",
  },
  /** White ink and a faint card for a form on a dark painted backdrop, in either appearance. */
  onBackdrop: { ios: () => "#ffffff", android: () => "#ffffff", web: "#ffffff" },
  onBackdropSecondary: {
    ios: () => "rgba(255, 255, 255, 0.76)",
    android: () => "rgba(255, 255, 255, 0.76)",
    web: "rgba(255, 255, 255, 0.76)",
  },
  onBackdropTertiary: {
    ios: () => "rgba(255, 255, 255, 0.5)",
    android: () => "rgba(255, 255, 255, 0.5)",
    web: "rgba(255, 255, 255, 0.5)",
  },
  onBackdropSeparator: {
    ios: () => "rgba(255, 255, 255, 0.18)",
    android: () => "rgba(255, 255, 255, 0.18)",
    web: "rgba(255, 255, 255, 0.18)",
  },
  /** The off track of a switch on the dark backdrop, where the system's own disappears. */
  onBackdropTrack: {
    ios: () => "rgba(255, 255, 255, 0.28)",
    android: () => "rgba(255, 255, 255, 0.28)",
    web: "rgba(255, 255, 255, 0.28)",
  },
  /** Text on a solid white button over the backdrop. */
  onBackdropInverse: { ios: () => "#111111", android: () => "#111111", web: "#111111" },
  onBackdropCard: {
    ios: () => "rgba(255, 255, 255, 0.13)",
    android: () => "rgba(255, 255, 255, 0.13)",
    web: "rgba(255, 255, 255, 0.13)",
  },
  /** A field sunk into the backdrop: dark enough for white characters on any wash, red included. */
  onBackdropWell: {
    ios: () => "rgba(0, 0, 0, 0.26)",
    android: () => "rgba(0, 0, 0, 0.26)",
    web: "rgba(0, 0, 0, 0.26)",
  },
  /** Pointer hover wash for `row` controls (iPad/Mac pointer, Android mouse). */
  hover: {
    ios: () => Color.ios.quaternarySystemFill,
    android: () => schemeHex("rgba(120, 120, 128, 0.12)", "rgba(120, 120, 128, 0.24)"),
    web: "rgba(120, 120, 128, 0.12)",
  },
  accent: {
    ios: () => Color.ios.systemBlue,
    android: () => schemeHex("#007aff", "#0a84ff"),
    web: "#007aff",
  },
  accentText: {
    ios: () => "#ffffff",
    android: () => schemeHex("#ffffff", "#ffffff"),
    web: "#ffffff",
  },
  primaryAction: {
    ios: () => iosDynamic("#0057b8", "#78b7ff"),
    android: () => schemeHex("#0057b8", "#78b7ff"),
    web: "#0057b8",
  },
  primaryActionText: {
    ios: () => iosDynamic("#ffffff", "#001a33"),
    android: () => schemeHex("#ffffff", "#001a33"),
    web: "#ffffff",
  },
  interactiveText: {
    ios: () => iosDynamic("#0057b8", "#78b7ff"),
    android: () => schemeHex("#0057b8", "#78b7ff"),
    web: "#0057b8",
  },
  accentSurface: {
    ios: () => iosDynamic("#e8f2ff", "#102a43"),
    android: () => schemeHex("#e8f2ff", "#102a43"),
    web: "#e8f2ff",
  },
  onAccentSurface: {
    ios: () => Color.ios.systemBlue,
    android: () => schemeHex("#0057b8", "#78b7ff"),
    web: "#007aff",
  },
  success: {
    ios: () => Color.ios.systemGreen,
    android: () => schemeHex("#248a3d", "#30d158"),
    web: "#248a3d",
  },
  /** Green marks on a dark colour wash, where the light-scheme success green sinks. */
  successOnBackdrop: {
    ios: () => Color.ios.systemGreen,
    android: () => "#30d158",
    web: "#30d158",
  },
  /** State text on the plain page: the system hues are too light for 4.5:1 on a white background. */
  successText: {
    ios: () => iosDynamic("#1e6e32", "#30d158"),
    android: () => schemeHex("#1e6e32", "#30d158"),
    web: "#1e6e32",
  },
  warningText: {
    ios: () => iosDynamic("#a14a00", "#ff9f0a"),
    android: () => schemeHex("#a14a00", "#ff9f0a"),
    web: "#a14a00",
  },
  destructiveText: {
    ios: () => iosDynamic("#c20012", "#ff6961"),
    android: () => schemeHex("#c20012", "#ff6961"),
    web: "#c20012",
  },
  successSurface: {
    ios: () => iosDynamic("#e8f7ed", "#10351c"),
    android: () => schemeHex("#e8f7ed", "#10351c"),
    web: "#e8f7ed",
  },
  onSuccessSurface: {
    ios: () => Color.ios.systemGreen,
    android: () => schemeHex("#248a3d", "#30d158"),
    web: "#248a3d",
  },
  warning: {
    ios: () => Color.ios.systemOrange,
    android: () => schemeHex("#c25d00", "#ff9f0a"),
    web: "#c25d00",
  },
  warningSurface: {
    ios: () => iosDynamic("#fff3e0", "#3b260c"),
    android: () => schemeHex("#fff3e0", "#3b260c"),
    web: "#fff3e0",
  },
  onWarningSurface: {
    ios: () => Color.ios.systemOrange,
    android: () => schemeHex("#c25d00", "#ff9f0a"),
    web: "#c25d00",
  },
  destructive: {
    ios: () => Color.ios.systemRed,
    android: () => schemeHex("#d70015", "#ff453a"),
    web: "#d70015",
  },
  /** Destructive text that stays readable on a painted backdrop. */
  onBackdropDestructive: { ios: () => "#ffb3ae", android: () => "#ffb3ae", web: "#ffb3ae" },
  /** A solid red that carries white text, over any backdrop. */
  destructiveFill: { ios: () => "#d70015", android: () => "#d70015", web: "#d70015" },
  /** The error toast's glass tint: red enough for white text, clear enough to stay glass. */
  destructiveGlassTint: {
    ios: () => "rgba(215, 0, 21, 0.62)",
    android: () => "#d70015",
    web: "#d70015",
  },
  destructiveSurface: {
    ios: () => iosDynamic("#fff0f0", "#3a1114"),
    android: () => schemeHex("#fff0f0", "#3a1114"),
    web: "#fff0f0",
  },
  onDestructiveSurface: {
    ios: () => Color.ios.systemRed,
    android: () => schemeHex("#d70015", "#ff453a"),
    web: "#d70015",
  },
  goldSurface: {
    ios: () => iosDynamic("#fff8d6", "#332a05"),
    android: () => schemeHex("#fff8d6", "#332a05"),
    web: "#fff8d6",
  },
  onGoldSurface: {
    ios: () => iosDynamic("#8a6100", "#ffd60a"),
    android: () => schemeHex("#8a6100", "#ffd60a"),
    web: "#8a6100",
  },
  purple: {
    ios: () => Color.ios.systemPurple,
    android: () => schemeHex("#af52de", "#bf5af2"),
    web: "#af52de",
  },
  purpleSurface: {
    ios: () => iosDynamic("#f5ebff", "#2b1a3d"),
    android: () => schemeHex("#f5ebff", "#2b1a3d"),
    web: "#f5ebff",
  },
  onPurpleSurface: {
    ios: () => Color.ios.systemPurple,
    android: () => schemeHex("#af52de", "#bf5af2"),
    web: "#af52de",
  },
  /** Settings-style icon tile behind a white glyph (profile link networks, #934). */
  iconTile: {
    ios: () => Color.ios.systemGray,
    android: () => schemeHex("#8e8e93", "#8e8e93"),
    web: "#8e8e93",
  },
  onIconTile: {
    // Fixed white: the tile is gray in both appearances.
    ios: () => "#ffffff",
    android: () => schemeHex("#ffffff", "#ffffff"),
    web: "#ffffff",
  },
  /** Count/alert badge label on a filled red or orange badge: white in both appearances. */
  onBadge: {
    ios: () => "#ffffff",
    android: () => schemeHex("#ffffff", "#ffffff"),
    web: "#ffffff",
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
  /** The camera cutout's black that a profile photo is drawn into, and the photo viewer's ground (H55). */
  cutout: string;
  /** The ground behind a live camera preview, black in both appearances. */
  cameraGround: string;
  /** Native drop shadows stay black in both appearances. */
  shadow: string;
  glassLightSurface: string;
  glassDarkSurface: string;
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
    passInk: "#000000",
    passMutedInk: "#6c6c70",
    cutout: "#000000",
    cameraGround: "#000000",
    shadow: "#000000",
    glassLightSurface,
    glassDarkSurface,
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
      value: Platform.OS === "ios" ? spec.ios() : spec.web,
    });
  }
  return palette;
}

/** Platform semantic colors: UIKit on iOS, Material You on Android, fixed fallbacks on web. */
export const colors = buildPalette();
