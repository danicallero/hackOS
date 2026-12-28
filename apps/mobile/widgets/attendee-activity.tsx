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
    return kit.eventLayout(props, {
      symbol: kit.kindSymbols[props.category] ?? "calendar",
      live: props.phase === "live" || environment.isStale === true,
      reduced: environment.isLuminanceReduced === true,
    });
  },
);

export const AttendeeActivity = createLiveActivity<AttendeeActivityLiveProps>(
  LIVE_ACTIVITY_WIDGET_NAMES.attendee_activity,
  AttendeeActivityLayout,
);
