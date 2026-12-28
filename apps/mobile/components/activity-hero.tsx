import {
  type ActivityKind,
  DEFAULT_ACTIVITY_KIND,
  toActivityKind,
} from "@hackos/shared/activity-kinds";
import MaskedView from "@react-native-masked-view/masked-view";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import { SymbolView } from "@/components/symbol";
import { useDrift } from "@/components/use-drift";
import { activityKindSymbol } from "@/lib/activity-kind-symbol";
import { colors } from "@/theme";

type Mesh = readonly [string, string, string];

const MESH: Record<ActivityKind, Mesh> = {
  activity: ["46, 188, 184", "78, 122, 240", "148, 104, 232"],
  meal: ["255, 138, 101", "255, 188, 76", "234, 98, 142"],
  games: ["80, 200, 120", "46, 188, 184", "78, 122, 240"],
  workshop: ["134, 92, 240", "218, 92, 200", "76, 134, 255"],
  talk: ["46, 122, 255", "44, 198, 222", "112, 92, 232"],
  ceremony: ["250, 186, 62", "240, 110, 134", "152, 102, 232"],
  deadline: ["244, 82, 74", "255, 150, 44", "198, 62, 150"],
  other: ["46, 188, 184", "78, 122, 240", "148, 104, 232"],
};

/** An irreversible account action must not borrow a category's meaning. */
const PAGE_MESH: Record<string, Mesh> = {
  destructive: ["236, 64, 60", "220, 48, 84", "176, 32, 52"],
};

function meshFor(type: string | null): Mesh {
  return (
    (type ? PAGE_MESH[type] : undefined) ?? MESH[toActivityKind(type) ?? DEFAULT_ACTIVITY_KIND]
  );
}

function mix(rgb: string, base: number, amount: number) {
  const channels = rgb
    .split(",")
    .map((channel) => Math.round(base + (Number(channel) - base) * amount));
  return `rgb(${channels.join(", ")})`;
}

/**
 * The brightest a wash under white text may be (WCAG relative luminance): the secondary text of a
 * card on it still has 4.5:1, also where the large faint symbol is behind that card. Yellow and green get there far sooner than blue, so the limit is on
 * the result and not on the strength.
 */
const WHITE_TEXT_LUMINANCE = 0.062;
/** The brightest a solid tile under a white symbol may be: 3:1. */
const WHITE_SYMBOL_LUMINANCE = 0.3;

function luminance(channels: number[]) {
  const [r, g, b] = channels.map((value) => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function holdWhiteText(rgb: string, brightest = WHITE_TEXT_LUMINANCE) {
  const channels = rgb.split(",").map(Number);
  let strength = 1;
  while (luminance(channels.map((channel) => channel * strength)) > brightest) {
    strength -= 0.01;
  }
  return channels.map((channel) => Math.floor(channel * strength)).join(", ");
}

/** A blend is never brighter than its brightest colour, so these hold white text in any mix. */
function whiteTextMesh(type: string | null): Mesh {
  const [a, b, c] = meshFor(type);
  return [holdWhiteText(a), holdWhiteText(b), holdWhiteText(c)];
}

export function backdropStops(type: string | null, dark: boolean, rich = false, vivid = false) {
  const [a, , c] = meshFor(type);
  const base = dark ? 0 : 255;
  const strengths = vivid
    ? [0.78, 0.68, 0.58]
    : dark
      ? rich
        ? [0.52, 0.44, 0.36]
        : [0.34, 0.24, 0.14]
      : [0.3, 0.26, 0.18];
  const stops = [
    mix(a, base, strengths[0]),
    mix(c, base, strengths[1]),
    mix(c, base, strengths[2]),
  ];
  if (!dark || !(rich || vivid)) return stops;
  return stops.map((stop) => `rgb(${holdWhiteText(stop.slice(4, -1))})`);
}

/** H45. */
export function ActivityBackdrop({
  type,
  dark,
  rich = false,
  vivid = false,
}: {
  type: string | null;
  dark: boolean;
  /** Keeps the hue to the bottom edge, for a dark surface that is all card and no photo. */
  rich?: boolean;
  /** Brighter, still dark enough for white text: for a screen that is mostly wash. */
  vivid?: boolean;
}) {
  const [top, middle, bottom] = backdropStops(type, dark, rich, vivid);
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          experimental_backgroundImage: `linear-gradient(to bottom, ${top} 0%, ${middle} 55%, ${bottom} 100%)`,
        },
      ]}
    />
  );
}

/**
 * What a sheet lays under white text. Only Liquid Glass shows the page through it: on the plain
 * sheet of Android and iOS before 26 a translucent tint would let a light page through (H55).
 */
export function sheetTint(rgb: string) {
  return `rgba(${holdWhiteText(rgb)}, ${isRealLiquidGlassAvailable() ? 0.6 : 1})`;
}

export function activityTint(type: string | null) {
  const [a] = meshFor(type);
  return sheetTint(mix(a, 0, 0.3).slice(4, -1));
}

/** A small tile with the activity's white symbol. */
export function activityTile(type: string | null): [string, string] {
  const [a, b] = meshFor(type);
  return [
    `rgb(${holdWhiteText(a, WHITE_SYMBOL_LUMINANCE)})`,
    `rgb(${holdWhiteText(b, WHITE_SYMBOL_LUMINANCE)})`,
  ];
}

export function activityColors(type: string | null): [string, string] {
  const [a, b] = meshFor(type);
  return [`rgb(${a})`, `rgb(${b})`];
}

// Same box as `ImageHero`: it starts above the content to cover the pull-down bounce.
export const HERO_TOP = -300;
export const HERO_HEIGHT = 640;

/** Text on a dark page is white, so a dark hero is never brighter than white text allows. */
export function heroMesh(type: string | null, dark: boolean): Mesh {
  return dark ? whiteTextMesh(type) : meshFor(type);
}

/** What the hero paints, topmost first: blobs over a sheet that goes from one colour to the other. */
export function heroPaint(type: string | null, dark: boolean) {
  const [a, b, c] = heroMesh(type, dark);
  return {
    alpha: dark ? 0.5 : 0.62,
    blobs: [
      { rgb: b, reach: 260, x: 0.92, y: 0.52 },
      { rgb: c, reach: 300, x: 0.04, y: 0.74 },
      { rgb: a, reach: 380, x: 0.34, y: 0.46 },
    ],
    sheet: { top: { rgb: a, alpha: 0.28 }, bottom: { rgb: c, alpha: 0.18 } },
  };
}

/** H45. */
export function ActivityHero({
  type,
  dark,
  showSymbol = true,
}: {
  type: string | null;
  dark: boolean;
  showSymbol?: boolean;
}) {
  const { alpha, blobs, sheet } = heroPaint(type, dark);
  const drift = useDrift();
  const sway = useAnimatedStyle(() => ({
    transform: [
      { translateX: drift.value * 14 },
      { translateY: drift.value * 18 },
      { rotate: `${drift.value * 4 - 14}deg` },
      { scale: 1 + drift.value * 0.03 },
    ],
  }));
  return (
    <View
      pointerEvents="none"
      style={{ height: HERO_HEIGHT, left: 0, position: "absolute", right: 0, top: HERO_TOP }}
    >
      <MaskedView
        style={StyleSheet.absoluteFill}
        maskElement={
          <View
            style={{
              experimental_backgroundImage:
                "linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,1) 58%, rgba(0,0,0,0) 100%)",
              flex: 1,
            }}
          />
        }
      >
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              experimental_backgroundImage: [
                ...blobs.map(
                  ({ rgb, reach, x, y }) =>
                    `radial-gradient(circle ${reach}px at ${x * 100}% ${y * 100}%, rgba(${rgb}, ${alpha}) 0%, rgba(${rgb}, 0) 100%)`,
                ),
                `linear-gradient(to bottom, rgba(${sheet.top.rgb}, ${sheet.top.alpha}), rgba(${sheet.bottom.rgb}, ${sheet.bottom.alpha}))`,
              ].join(", "),
            },
          ]}
        />
        {showSymbol ? (
          <Animated.View style={[{ position: "absolute", right: -8, top: 360 }, sway]}>
            <SymbolView
              accessible={false}
              name={activityKindSymbol(type)}
              size={300}
              tintColor={dark ? colors.onBackdropSymbol : "rgba(255,255,255,0.45)"}
            />
          </Animated.View>
        ) : null}
      </MaskedView>
    </View>
  );
}
