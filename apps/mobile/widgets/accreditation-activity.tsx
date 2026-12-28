import type { AccreditationLiveProps } from "@hackos/shared/live-activities";
import { LIVE_ACTIVITY_WIDGET_NAMES } from "@hackos/shared/live-activities";
import { createLiveActivity, type LiveActivityEnvironment } from "expo-widgets";
import { type LiveActivityKit, withLiveActivityKit } from "./live-activity-kit";

/**
 * H22/H24/H27, #966: accreditation desk Live Activity for `accredit:scan` holders.
 *
 * See `queue-activity.tsx` for the `'widget'` runtime constraints.
 */
export const AccreditationActivityLayout = withLiveActivityKit(
  (props: AccreditationLiveProps, environment: LiveActivityEnvironment, kit: LiveActivityKit) => {
    "widget";

    // A newer, incompatible props shape degrades to a bare symbol.
    if (props.v !== 1 || !props.labels) {
      return kit.capped(
        kit.fallback(
          typeof props.accredited === "number" ? String(props.accredited) : "",
          "person.fill.checkmark",
        ),
      );
    }
    const labels = props.labels;
    return kit.scoreLayout({
      title: labels.title,
      // `person.badge.key` is clipped at its own bounds in the compact slot (the key was cut, or
      // vanished with a wider frame); this one draws inside them.
      symbol: "person.fill.checkmark",
      count: props.accredited,
      total: props.eligible,
      place: null,
      labels: { noun: labels.accredited, ofPeople: labels.ofPeople, ofTotal: labels.ofTotal },
      timeLeft: labels.timeLeft,
      endsAt: props.endsAt,
      scanUrl: props.scanUrl,
      scanLabel: labels.scan,
      reduced: environment.isLuminanceReduced === true,
    });
  },
);

export const AccreditationActivity = createLiveActivity<AccreditationLiveProps>(
  LIVE_ACTIVITY_WIDGET_NAMES.accreditation,
  AccreditationActivityLayout,
);
