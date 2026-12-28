import { Text } from "@expo/ui/swift-ui";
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

    const draft = props.submission === "draft";
    const card = (tones: typeof kit.island | null, modifiers: typeof kit.bannerMods) => {
      const urgent = closing ? (tones?.red ?? null) : null;
      const accent = urgent ?? tones?.blue ?? null;
      const left = kit.countdown(props.endsAt, { size: 26, weight: "bold", color: accent });
      return kit.sentenceCard(
        {
          top: kit.small(labels.title),
          big: submitted
            ? kit.big(labels.submitted, tones?.green ?? null)
            : kit.around(labels.timeLeft ?? `${labels.closesIn} {time}`, left, {
                size: 26,
                weight: "bold",
                color: kit.colorMods(urgent),
              }),
          detail: submitted
            ? kit.countdownLine(`${labels.closesIn} {time}`, props.endsAt, accent)
            : draft
              ? kit.line(labels.notSubmitted, closing ? null : (tones?.amber ?? null))
              : null,
          bar: submitted ? null : kit.timeBar(props.startsAt, props.endsAt, accent),
        },
        modifiers,
      );
    };
    const watch = (color: string | null) => (reduced ? null : color);

    const glyph = (size: number) => kit.glyph(symbol, size, islandTone);
    return kit.capped({
      banner: card(reduced ? null : kit.lock, kit.bannerMods),
      bannerSmall: kit.watchCard({
        title: labels.titleShort ?? labels.title,
        status: submitted ? labels.submitted : draft ? (labels.draft ?? labels.notSubmitted) : null,
        statusColor: watch(submitted ? kit.island.green : closing ? null : kit.island.amber),
        time: kit.watchTime(props.endsAt, watch(closing ? kit.island.red : kit.island.blue)),
        symbol,
        color: watch(islandTone),
        progress: { from: props.startsAt, to: props.endsAt },
      }),
      compactLeading: glyph(15),
      compactTrailing: kit.islandCountdown(
        props.endsAt,
        closing ? kit.island.red : kit.island.blue,
      ),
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
