import { Image } from "@expo/ui/swift-ui";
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
    const reduced = environment.isLuminanceReduced === true;
    const count = (value: unknown) =>
      typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
    const accredited = count(props.accredited);
    const eligible = count(props.eligible);
    const share = eligible ? Math.min(1, accredited / eligible) : null;

    const figure = (side: number, accent: string | null) =>
      share !== null
        ? kit.ring(accredited, share, side, accent)
        : kit.countTile(accredited, undefined, side, reduced);
    const people = labels.ofPeople ?? labels.accredited;
    const facts = kit.facts(labels.title, kit.line(people), kit.small(labels.pace));
    const scan = (side: number) =>
      labels.scan ? kit.scanButton(props.scanUrl, labels.scan, reduced, side) : null;
    // `person.badge.key` is clipped at its own bounds in the compact slot (the
    // key was cut, or vanished with a wider frame); this one draws inside them.
    const glyph = (size: number) => (
      <Image systemName="person.fill.checkmark" color={kit.island.blue} size={size} />
    );

    return kit.capped({
      banner: kit.scoreCard(
        { figure: figure(76, reduced ? null : kit.lock.blue), facts, action: scan(52) },
        kit.bannerMods,
      ),
      bannerSmall: kit.scoreCard(
        {
          figure: figure(48, reduced ? null : kit.island.blue),
          facts: kit.facts(labels.title, kit.line(people, null, 1, 13), null),
          action: null,
        },
        kit.watchMods,
      ),
      compactLeading: glyph(15),
      compactTrailing: kit.ratio(accredited, eligible),
      minimal: share !== null ? kit.gauge(share, 28, kit.island.blue) : glyph(20),
      expandedLeading: kit.islandSide(figure(56, kit.island.blue), "leading"),
      expandedTrailing: kit.islandSide(scan(52) ?? glyph(24), "trailing"),
      expandedBottom: kit.scoreCard({ figure: null, facts, action: null }, kit.bottomMods),
    });
  },
);

export const AccreditationActivity = createLiveActivity<AccreditationLiveProps>(
  LIVE_ACTIVITY_WIDGET_NAMES.accreditation,
  AccreditationActivityLayout,
);
