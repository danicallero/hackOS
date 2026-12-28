import { Image, Text } from "@expo/ui/swift-ui";
import type { DeadlineLiveProps } from "@hackos/shared/live-activities";
import { LIVE_ACTIVITY_WIDGET_NAMES } from "@hackos/shared/live-activities";
import { createLiveActivity, type LiveActivityEnvironment } from "expo-widgets";
import { type LiveActivityKit, withLiveActivityKit } from "./live-activity-kit";

/**
 * H19/H20, #966. A `null` submission is unknown (e.g. a project submission team not imported
 * yet) and shows no status at all, never "Still a draft".
 *
 * See `queue-activity.tsx` for the `'widget'` runtime constraints.
 */
export const DeadlineActivityLayout = withLiveActivityKit(
  (props: DeadlineLiveProps, environment: LiveActivityEnvironment, kit: LiveActivityKit) => {
    "widget";

    // A newer, incompatible props shape degrades to the title.
    if (props.v !== 1 || !props.labels) {
      return kit.capped(kit.fallback(props.projectName, "tray.and.arrow.up.fill"));
    }
    const labels = props.labels;
    const closing = props.phase === "closing";
    const submitted = props.phase === "submitted";
    const reduced = environment.isLuminanceReduced === true;
    const symbol = submitted ? "checkmark.circle.fill" : "tray.and.arrow.up.fill";
    const islandTone = kit.island[submitted ? "green" : closing ? "red" : "blue"];

    const card = (
      tones: typeof kit.island | null,
      modifiers: typeof kit.bannerMods,
      watch = false,
    ) => {
      const size = watch ? 22 : 26;
      const detailSize = watch ? 13 : 15;
      const urgent = closing ? (tones?.red ?? null) : null;
      const left = kit.countdown(props.endsAt, { size, weight: "bold", color: urgent });
      return kit.sentenceCard(
        {
          top: kit.small(labels.title),
          big: submitted
            ? kit.big(labels.submitted, tones?.green ?? null, size)
            : kit.around(labels.timeLeft ?? `${labels.closesIn} {time}`, left, {
                size,
                weight: "bold",
                color: kit.colorMods(urgent),
                inset: 3,
              }),
          detail: submitted
            ? kit.countdownLine(labels.closesIn, props.endsAt, detailSize)
            : props.submission === "draft"
              ? kit.line(
                  labels.notSubmitted,
                  closing ? null : (tones?.amber ?? null),
                  1,
                  detailSize,
                )
              : null,
          bar:
            submitted || watch
              ? null
              : kit.timeBar(props.startsAt, props.endsAt, urgent ?? tones?.blue ?? null),
        },
        modifiers,
      );
    };

    const glyph = (size: number) => <Image systemName={symbol} color={islandTone} size={size} />;
    return kit.capped({
      banner: card(reduced ? null : kit.lock, kit.bannerMods),
      bannerSmall: card(reduced ? null : kit.island, kit.watchMods, true),
      compactLeading: glyph(15),
      compactTrailing: kit.countdown(props.endsAt, {
        size: 12,
        form: "short",
        color: closing ? kit.island.red : null,
      }) ?? <Text> </Text>,
      minimal: glyph(20),
      expandedLeading: kit.islandSide(glyph(18), "leading"),
      expandedTrailing: <Text> </Text>,
      expandedBottom: card(kit.island, kit.bottomMods),
    });
  },
);

export const DeadlineActivity = createLiveActivity<DeadlineLiveProps>(
  LIVE_ACTIVITY_WIDGET_NAMES.deadline,
  DeadlineActivityLayout,
);
