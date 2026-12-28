import { Image, Text } from "@expo/ui/swift-ui";
import type { AttendeeActivityLiveProps } from "@hackos/shared/live-activities";
import { LIVE_ACTIVITY_WIDGET_NAMES } from "@hackos/shared/live-activities";
import { createLiveActivity, type LiveActivityEnvironment } from "expo-widgets";
import { type LiveActivityKit, withLiveActivityKit } from "./live-activity-kit";

/**
 * H59, #966.
 *
 * Live begins at the start without a push: an upcoming state is stale from `startsAt`
 * (`liveActivityStaleDate`), and iOS re-renders it then with `environment.isStale`, which this
 * layout reads as live.
 *
 * See `queue-activity.tsx` for the `'widget'` runtime constraints. A missing label hides its
 * element, never falls back to copy.
 */
export const AttendeeActivityLayout = withLiveActivityKit(
  (
    props: AttendeeActivityLiveProps,
    environment: LiveActivityEnvironment,
    kit: LiveActivityKit,
  ) => {
    "widget";

    // APNs delivers props straight to this layout, so a newer, incompatible
    // shape (`v` bumped, see LIVE_ACTIVITY_PROPS_VERSION) degrades to the name
    // instead of rendering half-understood fields (or an invalid timer range).
    if (props.v !== 1 || !props.labels) {
      return kit.capped(kit.fallback(props.name, "calendar"));
    }
    const labels = props.labels;
    const live =
      props.phase === "live" || (props.phase === "upcoming" && environment.isStale === true);
    const target = live ? props.endsAt : props.startsAt;
    const symbol = kit.kindSymbols[props.category] ?? "calendar";
    const context = [props.location, labels.startTime].filter(Boolean).join(", ");
    const longName = props.name.length > 26;

    const card = (accent: string | null, modifiers: typeof kit.bannerMods, watch = false) =>
      kit.sentenceCard(
        {
          top: kit.small(context),
          big: kit.big(props.name, null, watch || longName ? 20 : 26, longName ? 2 : 1),
          detail: kit.countdownLine(
            live ? labels.endsIn : labels.startsIn,
            target,
            watch ? 13 : 15,
          ),
          bar: live && !watch ? kit.timeBar(props.startsAt, props.endsAt, accent) : null,
        },
        modifiers,
      );
    const glyph = (size: number) => (
      <Image systemName={symbol} color={kit.island.blue} size={size} />
    );

    return kit.capped({
      banner: card(environment.isLuminanceReduced ? null : kit.lock.blue, kit.bannerMods),
      bannerSmall: card(null, kit.watchMods, true),
      compactLeading: glyph(15),
      compactTrailing: kit.countdown(target, { size: 12, form: "short" }) ?? <Text> </Text>,
      minimal: glyph(20),
      expandedLeading: kit.islandSide(glyph(18), "leading"),
      expandedTrailing: <Text> </Text>,
      expandedBottom: card(kit.island.blue, kit.bottomMods),
    });
  },
);

export const AttendeeActivity = createLiveActivity<AttendeeActivityLiveProps>(
  LIVE_ACTIVITY_WIDGET_NAMES.attendee_activity,
  AttendeeActivityLayout,
);
