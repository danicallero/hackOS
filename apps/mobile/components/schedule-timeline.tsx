import {
  type ActivityKind,
  DEFAULT_ACTIVITY_KIND,
  toActivityKind,
} from "@hackos/shared/activity-kinds";
import { useWindowDimensions, View } from "react-native";
import { activityColors } from "@/components/activity-hero";
import { SymbolView } from "@/components/symbol";
import { activityKindSymbol } from "@/lib/schedule";
import { colors, radius, space, type as typography } from "@/theme";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER } from "@/theme/dynamic-type";

type Tone = "neutral" | "green" | "purple" | "blue" | "gold" | "orange";

/** Category identity is stable across surfaces (`docs/design/README.md` §2, schedule categories). */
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
    neutral: { surface: colors.surface, foreground: colors.onElevatedSurface },
    green: { surface: colors.successSurface, foreground: colors.onSuccessSurface },
    purple: { surface: colors.purpleSurface, foreground: colors.onPurpleSurface },
    blue: { surface: colors.accentSurface, foreground: colors.onAccentSurface },
    gold: { surface: colors.goldSurface, foreground: colors.onGoldSurface },
    orange: { surface: colors.warningSurface, foreground: colors.onWarningSurface },
  }[toneOf(type)];
}

export const TIMELINE_NODE = 28;
export const COMPACT_TIMELINE_NODE = space.row;
export const TIMELINE_NODE_TOP = space.md;

export function TimelineNode({
  type,
  live,
  past,
  compact = false,
}: {
  type: string | null;
  live: boolean;
  past: boolean;
  compact?: boolean;
}) {
  const tone = scheduleKindColors(type);
  const nodeSize = compact ? COMPACT_TIMELINE_NODE : TIMELINE_NODE;
  return (
    <View
      style={{
        alignItems: "center",
        backgroundColor: compact
          ? activityColors(type)[0]
          : live
            ? colors.accent
            : past
              ? colors.surface
              : tone.surface,
        borderRadius: radius.full,
        height: nodeSize,
        justifyContent: "center",
        width: nodeSize,
      }}
    >
      {compact ? null : (
        <SymbolView
          accessible={false}
          name={activityKindSymbol(type)}
          size={14}
          tintColor={live ? colors.accentText : past ? colors.tertiaryLabel : tone.foreground}
        />
      )}
    </View>
  );
}

/** `progress` (0 to 1) fills the line below the node. */
export function TimelineRail({
  type,
  first,
  last,
  progress,
  past,
  compact = false,
}: {
  type: string | null;
  first: boolean;
  last: boolean;
  progress: number | null;
  past: boolean;
  compact?: boolean;
}) {
  const live = progress !== null;
  const nodeSize = compact ? COMPACT_TIMELINE_NODE : TIMELINE_NODE;
  const { fontScale } = useWindowDimensions();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ alignItems: "center", alignSelf: "stretch", width: nodeSize }}
    >
      <View
        style={{
          backgroundColor: first ? colors.transparent : colors.separator,
          height: compact
            ? TIMELINE_NODE_TOP +
              (typography.footnote.lineHeight *
                Math.min(fontScale, CHROME_MAX_FONT_SIZE_MULTIPLIER) -
                nodeSize) /
                2
            : TIMELINE_NODE_TOP,
          width: 2,
        }}
      />
      <TimelineNode type={type} live={live} past={past} compact={compact} />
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
