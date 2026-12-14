import { createContext, type ReactNode, type RefObject, useMemo } from "react";
import { StyleSheet, type Text, View } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import {
  ActivityBackdrop,
  ActivityHero,
  activityTint,
  washSurface,
} from "@/components/activity-hero";
import { DriftingSymbol } from "@/components/drifting-symbol";
import { BACKDROP_INK, InkContext, PAGE_INK } from "@/components/form-ink";
import { SideBleed } from "@/components/side-bleed";
import { useColorScheme } from "@/components/useColorScheme";
import { colors } from "@/theme";

/**
 * The help desk's own hue family: the shared mesh of the talk category (blue through indigo),
 * which the semantic warning and success marks of a request read against.
 */
export const HELP_DESK_TINT = "talk";

/**
 * Where the page is scrolled. `progress` (0 to 1) is the one scroll-driven value the large title
 * fades out by and the bar's compact title fades in by, so the two never show together.
 */
export const HelpScrollContext = createContext<{
  scrolled: boolean;
  titleShown: boolean;
  progress: SharedValue<number> | null;
  /** The large title's text, measured on screen to time the bar's title. */
  nameRef: RefObject<(Text & View) | null> | null;
}>({ scrolled: false, titleShown: false, progress: null, nameRef: null });

/** Which hue an opened request takes: live ones the help desk's, closed ones their own. */
export type HelpTone = "live" | "resolved" | "cancelled";

/** A calm red, strong enough to read as an alert state without competing with the text. */
const CANCELLED_RGB = "214, 62, 72";
/** Closed requests sit calmer than live ones, but never flat. */
const TONE_STRENGTH: Record<HelpTone, number> = { live: 0.75, resolved: 0.7, cancelled: 1 };
/** The large faint figure of the hero, as an activity's category mark: the state itself, drifting slightly. */
const STATE_MARK = {
  live: "hourglass",
  resolved: "party.popper",
  cancelled: "xmark.circle",
} as const;
const MESH_TYPE: Record<Exclude<HelpTone, "cancelled">, string> = {
  live: HELP_DESK_TINT,
  resolved: "games",
};

/** Eases to fully transparent at its last stop, so the band has no edge against the page. */
export function cancelledHeroGradient(dark: boolean): string {
  const peak = dark ? 0.34 : 0.3;
  const stop = (share: number, at: number) =>
    `rgba(${CANCELLED_RGB}, ${Math.round(peak * share * 100) / 100}) ${at}%`;
  return `linear-gradient(to bottom, ${stop(1, 0)}, ${stop(0.75, 25)}, ${stop(0.4, 50)}, ${stop(0.15, 75)}, rgba(${CANCELLED_RGB}, 0) 100%)`;
}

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
            experimental_backgroundImage: `linear-gradient(to bottom, rgba(${CANCELLED_RGB}, ${dark ? 0.3 : 0.22}) 0%, rgba(${CANCELLED_RGB}, ${dark ? 0.2 : 0.14}) 55%, rgba(${CANCELLED_RGB}, ${dark ? 0.1 : 0.06}) 100%)`,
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
      <View style={{ height: 640, experimental_backgroundImage: cancelledHeroGradient(dark) }} />
    ) : (
      <ActivityHero dark={dark} showSymbol={false} type={MESH_TYPE[tone]} />
    );
  return (
    <>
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
      <DriftingSymbol
        name={STATE_MARK[tone]}
        top={0}
        size={220}
        tint={dark ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.32)"}
      />
    </>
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
