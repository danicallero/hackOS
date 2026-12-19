import {
  type ActivityKind,
  DEFAULT_ACTIVITY_KIND,
  toActivityKind,
} from "@hackos/shared/activity-kinds";
import MaskedView from "@react-native-masked-view/masked-view";
import { type ColorValue, DynamicColorIOS, Platform, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useDrift } from "@/components/auth-backdrop";
import { SymbolView } from "@/components/symbol";
import { activityKindSymbol } from "@/lib/activity-kind-symbol";

type Mesh = readonly [string, string, string];

/** Three neighbouring hues per category, as "r, g, b". */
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

/**
 * Washes that are not a category: an Account page whose action cannot be undone reads as such
 * (deleting the account) without borrowing a category's meaning.
 */
const PAGE_MESH: Record<string, Mesh> = {
  destructive: ["236, 64, 60", "220, 48, 84", "176, 32, 52"],
};

function meshFor(type: string | null): Mesh {
  return (
    (type ? PAGE_MESH[type] : undefined) ?? MESH[toActivityKind(type) ?? DEFAULT_ACTIVITY_KIND]
  );
}

/** Cards on the tinted page let its colour through. */
export const washSurface: ColorValue | undefined =
  Platform.OS === "ios"
    ? DynamicColorIOS({ light: "rgba(255, 255, 255, 0.78)", dark: "rgba(255, 255, 255, 0.11)" })
    : undefined;

function mix(rgb: string, base: number, amount: number) {
  const channels = rgb
    .split(",")
    .map((channel) => Math.round(base + (Number(channel) - base) * amount));
  return `rgb(${channels.join(", ")})`;
}

/** The wash's colours at the top, at 55 % and at the bottom edge. */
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
  return [mix(a, base, strengths[0]), mix(c, base, strengths[1]), mix(c, base, strengths[2])];
}

/** H45: the whole page takes the category's colour, so its surfaces stand out from it. */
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

/** The category's hue as a darkening wash, thin enough for a sheet's glass to show through. */
export function activityTint(type: string | null, opacity: number) {
  const [a] = meshFor(type);
  return mix(a, 0, 0.3).replace("rgb(", "rgba(").replace(")", `, ${opacity})`);
}

/** The category's two leading hues, for marks drawn on the page. */
export function activityColors(type: string | null): [string, string] {
  const [a, b] = meshFor(type);
  return [`rgb(${a})`, `rgb(${b})`];
}

// Same box as `ImageHero`: it starts above the content to cover the pull-down bounce.
const TOP = -300;
const HEIGHT = 640;

/** H45: the wash behind an activity's detail, a colour mesh with the category's own mark. */
export function ActivityHero({
  type,
  dark,
  showSymbol = true,
}: {
  type: string | null;
  dark: boolean;
  showSymbol?: boolean;
}) {
  const [a, b, c] = MESH[toActivityKind(type) ?? DEFAULT_ACTIVITY_KIND];
  const drift = useDrift();
  const sway = useAnimatedStyle(() => ({
    transform: [
      { translateX: drift.value * 14 },
      { translateY: drift.value * 18 },
      { rotate: `${drift.value * 4 - 14}deg` },
      { scale: 1 + drift.value * 0.03 },
    ],
  }));
  const strength = dark ? 0.5 : 0.62;
  const blob = (rgb: string, size: number, at: string, alpha = strength) =>
    `radial-gradient(circle ${size}px at ${at}, rgba(${rgb}, ${alpha}) 0%, rgba(${rgb}, 0) 100%)`;
  return (
    <View
      pointerEvents="none"
      style={{ height: HEIGHT, left: 0, position: "absolute", right: 0, top: TOP }}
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
                blob(b, 260, "92% 52%"),
                blob(c, 300, "4% 74%"),
                blob(a, 380, "34% 46%"),
                `linear-gradient(to bottom, rgba(${a}, 0.28), rgba(${c}, 0.18))`,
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
              tintColor={dark ? "rgba(255,255,255,0.1)" : "rgba(255,255,255,0.45)"}
            />
          </Animated.View>
        ) : null}
      </MaskedView>
    </View>
  );
}
