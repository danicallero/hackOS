import type { ActivityLiveProps } from "@hackos/shared/live-activities";
import { LIVE_ACTIVITY_WIDGET_NAMES } from "@hackos/shared/live-activities";
import { createLiveActivity, type LiveActivityEnvironment } from "expo-widgets";
import { type LiveActivityKit, withLiveActivityKit } from "./live-activity-kit";

/**
 * H24/H25/H26, #966. Until it can be scanned it is the card everyone else gets; from then on, the
 * scoreboard.
 *
 * That begins at the start without a push: an upcoming state is stale from `startsAt`
 * (`liveActivityStaleDate`), and iOS re-renders it then with `environment.isStale`. Scan appears at
 * once; the count is not known until the update arrives, so its ring is empty.
 *
 * See `queue-activity.tsx` for the `'widget'` runtime constraints. Fields and labels added
 * after v1 are optional: an absent one hides its element, never falls back to hardcoded copy.
 */
export const StaffActivityLayout = withLiveActivityKit(
  (props: ActivityLiveProps, environment: LiveActivityEnvironment, kit: LiveActivityKit) => {
    "widget";

    // APNs delivers props straight to this layout, so a newer, incompatible
    // shape (`v` bumped, see LIVE_ACTIVITY_PROPS_VERSION) degrades to the name
    // instead of rendering half-understood fields (or an invalid timer range).
    if (props.v !== 1 || !props.labels) {
      return kit.capped(kit.fallback(props.name, "person.3.fill"));
    }
    const labels = props.labels;
    const reduced = environment.isLuminanceReduced === true;
    const symbol = kit.kindSymbols[props.category] ?? "calendar";
    const counted = props.phase === "live";
    if (!counted && environment.isStale !== true) {
      return kit.eventLayout(props, { symbol, live: false, reduced });
    }
    return kit.scoreLayout({
      title: props.name,
      symbol,
      // H24/H25: distinct people scanned out of accredited people.
      count: counted ? props.scanned : null,
      total: props.accredited,
      place: props.location,
      labels: { noun: labels.scanned, ofPeople: labels.ofPeople, ofTotal: labels.ofTotal },
      timeLeft: labels.timeLeft ?? (labels.endsIn && `${labels.endsIn} {time}`),
      endsAt: props.endsAt,
      scanUrl: props.scanUrl,
      scanLabel: labels.scan,
      reduced,
    });
  },
);

export const StaffActivity = createLiveActivity<ActivityLiveProps>(
  LIVE_ACTIVITY_WIDGET_NAMES.activity,
  StaffActivityLayout,
);
