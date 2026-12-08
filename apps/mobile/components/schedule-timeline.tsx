import {
  type ActivityKind,
  DEFAULT_ACTIVITY_KIND,
  toActivityKind,
} from "@hackos/shared/activity-kinds";
import { View } from "react-native";
import { SymbolView } from "@/components/symbol";
import { activityKindSymbol } from "@/lib/schedule";
import { colors, radius, space } from "@/theme";

type Tone = "neutral" | "green" | "purple" | "blue" | "gold" | "orange";

/** Category identity is stable across surfaces (`docs/DESIGN.md`, schedule categories). */
const KIND_TONES: Record<ActivityKind, Tone> = {
  activity: "neutral",
  meal: "green",
  games: "green",
  workshop: "purple",
  talk: "blue",
  ceremony: "gold",
  deadline: "orange",
  other: "neutral",
};

function toneOf(type: string | null): Tone {
  return KIND_TONES[toActivityKind(type) ?? DEFAULT_ACTIVITY_KIND];
}

function scheduleKindColors(type: string | null) {
  return {
    neutral: { surface: colors.surface, foreground: colors.secondaryLabel },
    green: { surface: colors.successSurface, foreground: colors.onSuccessSurface },
    purple: { surface: colors.purpleSurface, foreground: colors.onPurpleSurface },
    blue: { surface: colors.accentSurface, foreground: colors.onAccentSurface },
    gold: { surface: colors.goldSurface, foreground: colors.onGoldSurface },
    orange: { surface: colors.warningSurface, foreground: colors.onWarningSurface },
  }[toneOf(type)];
}

export const TIMELINE_NODE = 28;
/** Distance from a row's top to its node, which lines the node up with the card's first lines. */
export const TIMELINE_NODE_TOP = space.md;

/**
 * One row's stretch of the day's line, with the item's category on it. `progress` (0 to 1) fills
 * the line below the node while the item is happening.
 */
export function TimelineRail({
  type,
  first,
  last,
  progress,
  past,
}: {
  type: string | null;
  first: boolean;
  last: boolean;
  progress: number | null;
  past: boolean;
}) {
  const tone = scheduleKindColors(type);
  const live = progress !== null;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ alignItems: "center", alignSelf: "stretch", width: TIMELINE_NODE }}
    >
      <View
        style={{
          backgroundColor: first ? colors.transparent : colors.separator,
          height: TIMELINE_NODE_TOP,
          width: 2,
        }}
      />
      <View
        style={{
          alignItems: "center",
          backgroundColor: live ? colors.accent : past ? colors.surface : tone.surface,
          borderRadius: radius.full,
          height: TIMELINE_NODE,
          justifyContent: "center",
          width: TIMELINE_NODE,
        }}
      >
        <SymbolView
          accessible={false}
          name={activityKindSymbol(type)}
          size={14}
          tintColor={live ? colors.accentText : past ? colors.tertiaryLabel : tone.foreground}
        />
      </View>
      <View
        style={{ backgroundColor: last ? colors.transparent : colors.separator, flex: 1, width: 2 }}
      >
        {live ? (
          <View
            style={{ backgroundColor: colors.accent, height: `${progress * 100}%`, width: 2 }}
          />
        ) : null}
      </View>
    </View>
  );
}
