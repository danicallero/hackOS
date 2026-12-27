/**
 * Non-color design tokens (H55, H59). Colors live in `theme/colors.ts`,
 * Dynamic Type caps in `theme/dynamic-type.ts`. `docs/design-mobile.md` explains
 * how the three fit together; screens import from `@/theme`.
 */
import type { TextStyle } from "react-native";

/** 4-pt grid with the two half-steps UIKit rows use (6, 10). */
export const space = {
  hair: 2,
  xxs: 4,
  xs: 6,
  sm: 8,
  row: 10,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

/**
 * One radius per role: `control` for fields, `container` for
 * inset-grouped sections and cards, `sheet` for large floating surfaces,
 * `full` for buttons and badges, as capsules. Always paired with `borderCurve: "continuous"`.
 */
export const radius = {
  chip: 10,
  control: 12,
  container: 24,
  sheet: 22,
  /** The top corners of a card that covers the whole screen. */
  screen: 48,
  full: 999,
  /** The card a code is held up on. */
  pass: 40,
} as const;

/**
 * Stacking ladder, low to high. Each step names a role; compare only within one stacking
 * context. `bandContent` and `bandControl` sit over a screen's `band` (blur or title surface,
 * whose own zIndex reaches past its wrapper on Android).
 */
export const zIndex = {
  raised: 1,
  band: 5,
  bandContent: 6,
  bandControl: 7,
  control: 10,
  overlay: 20,
  scannerControl: 30,
  drawer: 40,
  viewerControl: 200,
} as const;

/**
 * Apple's text styles. `compact` (14) is the app's one off-ramp step for
 * dense secondary lines. Weight is part of the style so a role never drifts.
 */
export const type = {
  largeTitle: { fontSize: 34, fontWeight: "700", lineHeight: 41 },
  title: { fontSize: 28, fontWeight: "700", lineHeight: 34 },
  title2: { fontSize: 22, fontWeight: "700", lineHeight: 28 },
  title3: { fontSize: 20, fontWeight: "600", lineHeight: 25 },
  headline: { fontSize: 17, fontWeight: "600", lineHeight: 22 },
  body: { fontSize: 17, fontWeight: "400", lineHeight: 22 },
  callout: { fontSize: 16, fontWeight: "400", lineHeight: 21 },
  subhead: { fontSize: 15, fontWeight: "400", lineHeight: 20 },
  compact: { fontSize: 14, fontWeight: "400", lineHeight: 19 },
  footnote: { fontSize: 13, fontWeight: "400", lineHeight: 18 },
  caption: { fontSize: 12, fontWeight: "400", lineHeight: 16 },
} as const satisfies Record<string, TextStyle>;

export type TypeVariant = keyof typeof type;

/** Gap between a sheet's corner and its round header control, so the control sits concentric with the corner. */
export const CONTROL_INSET = 20;

export const motion = {
  duration: { fast: 150, base: 250, slow: 400 },
  /** Interruptible spring for press, toggle and small layout changes. */
  spring: { damping: 20, stiffness: 320, mass: 0.8 },
  /** Larger surfaces: sheets, banners, expanding sections. */
  springSoft: { damping: 22, stiffness: 220, mass: 1 },
} as const;

/** Pressed-state feedback, identical on iOS and Android (no Material ripple). */
export const pressed = {
  /** Text-only and icon controls fade. */
  opacity: 0.6,
  /** Filled controls shrink slightly and dim. */
  scale: 0.96,
  filledOpacity: 0.9,
  /** A round button is small, so it shrinks more, and its whole circle takes the symbol's color. */
  circleScale: 0.9,
  circleHighlight: 0.2,
  /** Disabled controls. */
  disabledOpacity: 0.45,
} as const;

/** Pointer and keyboard feedback (iPad trackpad, Mac, Android mouse, hardware keyboards). */
export const pointer = {
  /** Text and icon controls dim slightly under the cursor (pressed is 0.6). */
  hoverOpacity: 0.8,
  /** Filled controls and cards under the cursor. */
  hoverFilledOpacity: 0.94,
  /** The circle of a round button under the cursor. */
  circleHighlight: 0.08,
  /** Keyboard focus ring, drawn in `colors.accent`. */
  focusRingWidth: 2,
  focusRingOffset: 2,
} as const;

/** The disclosure chevron of a row, whichever way it points. */
export const CHEVRON_SIZE = 13;

/** Apple HIG minimum touch target. */
export const MIN_TARGET = 44;

/**
 * A Settings-style list row: room for a label and a one-line subtitle, over the 44 pt minimum
 * (Apple HIG, lists and tables).
 */
export const ROW_MIN_HEIGHT = 52;
