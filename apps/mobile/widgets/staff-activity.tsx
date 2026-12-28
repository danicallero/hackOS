import { Image, Text } from "@expo/ui/swift-ui";
import type { ActivityLiveProps } from "@hackos/shared/live-activities";
import { LIVE_ACTIVITY_WIDGET_NAMES } from "@hackos/shared/live-activities";
import { createLiveActivity, type LiveActivityEnvironment } from "expo-widgets";
import { type LiveActivityKit, withLiveActivityKit } from "./live-activity-kit";

/**
 * H24/H25/H26, #966.
 *
 * Live begins at the start without a push: an upcoming state is stale from `startsAt`
 * (`liveActivityStaleDate`), and iOS re-renders it then with `environment.isStale`. Scan appears at
 * once; the counts are not known until the update arrives, so the figure is the time left.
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
    const counted = props.phase === "live";
    const live = counted || (props.phase === "upcoming" && environment.isStale === true);
    const symbol = kit.kindSymbols[props.category] ?? "person.3.fill";

    const count = (value: unknown) =>
      typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
    const scanned = count(props.scanned);
    // H24/H25: distinct people scanned out of accredited people.
    const accredited = counted ? count(props.accredited) : 0;
    const share = accredited ? Math.min(1, scanned / accredited) : null;
    const target = live ? props.endsAt : props.startsAt;

    const figure = (side: number, accent: string | null) =>
      share !== null
        ? kit.ring(scanned, share, side, accent)
        : counted
          ? kit.countTile(scanned, undefined, side, reduced)
          : kit.countdownTile(target, side, reduced);
    const facts = kit.facts(
      props.name,
      kit.line(counted ? (labels.ofPeople ?? labels.scanned) : props.location),
      live
        ? labels.until
          ? kit.small(labels.until)
          : kit.countdownLine(labels.endsIn, props.endsAt, 13)
        : kit.small(labels.startsAt),
    );
    const scan = (side: number) =>
      live && labels.scan ? kit.scanButton(props.scanUrl, labels.scan, reduced, side) : null;
    const glyph = (size: number) => (
      <Image systemName={symbol} color={kit.island.blue} size={size} />
    );

    return kit.capped({
      banner: kit.scoreCard(
        { figure: figure(76, reduced ? null : kit.lock.blue), facts, action: scan(52) },
        kit.bannerMods,
      ),
      bannerSmall: kit.scoreCard(
        {
          figure: figure(48, reduced ? null : kit.island.blue),
          facts: kit.facts(
            props.name,
            kit.line(counted ? (labels.ofPeople ?? labels.scanned) : props.location, null, 1, 13),
            null,
          ),
          action: null,
        },
        kit.watchMods,
      ),
      compactLeading: glyph(15),
      compactTrailing: counted
        ? kit.ratio(scanned, accredited)
        : (kit.countdown(target, { size: 12, form: "short" }) ?? <Text> </Text>),
      minimal: share !== null ? kit.gauge(share, 28, kit.island.blue) : glyph(20),
      expandedLeading: kit.islandSide(figure(56, kit.island.blue), "leading"),
      expandedTrailing: kit.islandSide(scan(52) ?? glyph(24), "trailing"),
      expandedBottom: kit.scoreCard({ figure: null, facts, action: null }, kit.bottomMods),
    });
  },
);

export const StaffActivity = createLiveActivity<ActivityLiveProps>(
  LIVE_ACTIVITY_WIDGET_NAMES.activity,
  StaffActivityLayout,
);
