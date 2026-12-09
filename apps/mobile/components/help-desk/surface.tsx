import { createContext, type ReactNode, useEffect, useMemo, useState } from "react";
import { Animated, type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import {
  ActivityBackdrop,
  ActivityHero,
  activityTint,
  washSurface,
} from "@/components/activity-hero";
import { BACKDROP_INK, InkContext, PAGE_INK } from "@/components/form-ink";
import { SideBleed } from "@/components/side-bleed";
import { useColorScheme } from "@/components/useColorScheme";
import { colors } from "@/theme";

/**
 * The help desk's own hue family: the shared mesh of the talk category (blue through indigo),
 * which the semantic warning and success marks of a request read against.
 */
export const HELP_DESK_TINT = "talk";

/** Where the page is scrolled: the large title gives way to the bar's compact title. */
export const HelpScrollContext = createContext({ scrolled: false, titleShown: false });

/** Fades its children out and back by a short timing, never switching them off in one frame. */
export function HelpFade({
  hidden,
  children,
  style,
}: {
  hidden: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const [opacity] = useState(() => new Animated.Value(hidden ? 0 : 1));
  useEffect(() => {
    Animated.timing(opacity, {
      toValue: hidden ? 0 : 1,
      duration: 160,
      useNativeDriver: true,
    }).start();
  }, [hidden, opacity]);
  return <Animated.View style={[style, { opacity }]}>{children}</Animated.View>;
}

/** Which hue an opened request takes: live ones the help desk's, closed ones their own. */
export type HelpTone = "live" | "resolved" | "cancelled";

const CANCELLED_RGB = "120, 134, 160";
/** Closed requests sit calmer than live ones, but never flat. */
const TONE_STRENGTH: Record<HelpTone, number> = { live: 0.75, resolved: 0.7, cancelled: 1 };
const MESH_TYPE: Record<Exclude<HelpTone, "cancelled">, string> = {
  live: HELP_DESK_TINT,
  resolved: "games",
};

/** The page-wide wash, running under the system's side column like Schedule's detail. */
export function HelpBackdrop({ tone = "live" }: { tone?: HelpTone }) {
  const dark = useColorScheme() === "dark";
  return (
    <SideBleed>
      {tone === "cancelled" ? (
        <View
          pointerEvents="none"
          style={{
            ...StyleSheet.absoluteFill,
            experimental_backgroundImage: `linear-gradient(to bottom, rgba(${CANCELLED_RGB}, ${dark ? 0.34 : 0.3}) 0%, rgba(${CANCELLED_RGB}, ${dark ? 0.2 : 0.16}) 55%, rgba(${CANCELLED_RGB}, ${dark ? 0.1 : 0.06}) 100%)`,
          }}
        />
      ) : (
        <View style={[StyleSheet.absoluteFill, { opacity: TONE_STRENGTH[tone] }]}>
          <ActivityBackdrop dark={dark} type={MESH_TYPE[tone]} />
        </View>
      )}
    </SideBleed>
  );
}

/**
 * The mesh at the top of an opened item, dimmed so text keeps its contrast, The hue follows the request's state.
 */
export function HelpHero({ tone = "live" }: { tone?: HelpTone }) {
  const dark = useColorScheme() === "dark";
  const mesh =
    tone === "cancelled" ? (
      <View
        style={{
          height: 460,
          experimental_backgroundImage: `radial-gradient(circle 380px at 34% 46%, rgba(${CANCELLED_RGB}, ${dark ? 0.4 : 0.38}) 0%, rgba(${CANCELLED_RGB}, 0) 100%), radial-gradient(circle 260px at 92% 40%, rgba(${CANCELLED_RGB}, ${dark ? 0.3 : 0.28}) 0%, rgba(${CANCELLED_RGB}, 0) 100%)`,
        }}
      />
    ) : (
      <ActivityHero dark={dark} showSymbol={false} type={MESH_TYPE[tone]} />
    );
  return (
    <View
      pointerEvents="none"
      style={{
        left: 0,
        opacity: 0.6 * TONE_STRENGTH[tone],
        position: "absolute",
        right: 0,
        top: tone === "cancelled" ? -300 : 0,
      }}
    >
      {mesh}
    </View>
  );
}

/** Grouped sections and rows on the wash take its colour through, as Schedule's cards do. */
export function HelpInk({ children, tinted }: { children: ReactNode; tinted: boolean }) {
  const scheme = useColorScheme();
  // biome-ignore lint/correctness/useExhaustiveDependencies: the semantic colours resolve per scheme, so the ink is rebuilt when it changes.
  const ink = useMemo(() => ({ ...PAGE_INK, card: washSurface ?? colors.surface }), [scheme]);
  if (!tinted) return children;
  return <InkContext.Provider value={ink}>{children}</InkContext.Provider>;
}

/**
 * The activity creator's glass for a help desk sheet: white ink over the hue's translucent wash,
 * so the page behind shows through. Android has no glass behind a sheet, so its wash is solid.
 */
export function HelpGlassInk({ children }: { children: ReactNode }) {
  const ink = useMemo(
    () => ({
      ...BACKDROP_INK,
      sheetTint: activityTint(HELP_DESK_TINT, process.env.EXPO_OS === "ios" ? 0.6 : 1),
    }),
    [],
  );
  return <InkContext.Provider value={ink}>{children}</InkContext.Provider>;
}
