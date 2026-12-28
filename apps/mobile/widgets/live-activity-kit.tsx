import {
  Gauge,
  HStack,
  Image,
  Link,
  ProgressView,
  Spacer,
  Text,
  VStack,
  ZStack,
} from "@expo/ui/swift-ui";
import {
  accessibilityLabel,
  allowsTightening,
  background,
  contentTransition,
  dynamicTypeSize,
  fixedSize,
  font,
  foregroundStyle,
  frame,
  gaugeStyle,
  labelsHidden,
  layoutPriority,
  lineLimit,
  minimumScaleFactor,
  monospacedDigit,
  padding,
  progressViewStyle,
  scaleEffect,
  tint,
} from "@expo/ui/swift-ui/modifiers";
import { ACTIVITY_KINDS, activityKind } from "@hackos/shared/activity-kinds";
import type { LiveActivityEnvironment } from "expo-widgets";
import type { ComponentProps } from "react";

type SFSymbol = ComponentProps<typeof Image>["systemName"];
type View = Parameters<typeof HStack>[0]["children"];
type Modifiers = Parameters<typeof HStack>[0]["modifiers"];
type Modifier = NonNullable<Modifiers>[number];
type Color = string | null;
type Slot = { width: number; alignment: "leading" | "center" | "trailing" };

/**
 * Layout pieces shared by every Live Activity (#1134). A `'widget'` function is
 * serialized into the extension on its own, so a module import is not available
 * there; `withLiveActivityKit` instead serializes this function next to the
 * layout and hands its result in as the third argument. Same constraints as the
 * layouts: only `@expo/ui/swift-ui` names, everything declared inside.
 */
export const liveActivityKit = () => {
  "widget";

  const secondary = foregroundStyle({ type: "hierarchical", style: "secondary" });
  const colorMods = (color: Color) => (color ? [foregroundStyle(color)] : []);

  // The Dynamic Island is always dark. The Lock Screen follows the system scheme, which
  // `environment.colorScheme` does not reliably report, so its colors are dynamic: the view's own
  // appearance resolves them. Always-On drops the accents and lets the system dim.
  const adaptive = (light: string, dark: string) =>
    ({ dynamic: { light, dark } }) as unknown as string;
  const island = { blue: "#0A84FF", green: "#30D158", red: "#FF453A", amber: "#FF9F0A" };
  const lock = {
    blue: adaptive("#007AFF", island.blue),
    green: adaptive("#248A3D", island.green),
    red: adaptive("#D70015", island.red),
    amber: adaptive("#C93400", island.amber),
  };
  const neutral = "#8E8E93";
  const reducedFill = "#3A3A3C";

  // HIG: compact regions hug their content. The frame only caps (`maxWidth`, no ideal width),
  // so a slot is as wide as its content and text scales down (#1171). Not `fixedSize`: it asked
  // for an open width and the content spilled past the island's edge.
  const islandSlot = (view: View, { width, alignment }: Slot) => (
    <HStack
      spacing={0}
      modifiers={[
        frame({ maxWidth: width, alignment }),
        minimumScaleFactor(0.6),
        dynamicTypeSize("large"),
      ]}
    >
      {view}
    </HStack>
  );
  // What it is on the left, the figure on the right, for every kind.
  const capped = <
    L extends { compactLeading: unknown; compactTrailing: unknown; minimal: unknown },
  >(
    layout: L,
  ) => ({
    ...layout,
    compactLeading: islandSlot(layout.compactLeading as View, { width: 40, alignment: "center" }),
    // As wide as `14 h 22 min`, the longest countdown.
    compactTrailing: islandSlot(layout.compactTrailing as View, { width: 68, alignment: "center" }),
    minimal: islandSlot(layout.minimal as View, { width: 36, alignment: "center" }),
  });

  // Expanded leading/trailing sit beside the TrueDepth camera, in a region
  // the system sizes. Content that refuses its proposal (`fixedSize`) grows
  // past the region into the sensor housing (#1171), so nothing inside these
  // regions is fixed: text shrinks to the region, at a fixed type size like
  // the compact slots. 8 pt keeps labels off the island's curved corners.
  const islandSide = (view: View, edge: "leading" | "trailing", air = 0) => (
    <VStack
      alignment={edge}
      modifiers={[
        padding({ [edge]: 8, top: 6 - air, bottom: air }),
        minimumScaleFactor(0.6),
        dynamicTypeSize("large"),
      ]}
    >
      {view}
    </VStack>
  );

  /** The symbol over a sentence, raised off the line below without making the island any taller. */
  const islandMark = (view: View) => islandSide(view, "leading", 6);

  const small = (text: string | null | undefined, color: Color = null) =>
    text ? (
      <Text
        modifiers={[
          font({ size: 13, weight: "medium" }),
          lineLimit(1),
          color ? foregroundStyle(color) : secondary,
        ]}
      >
        {text}
      </Text>
    ) : null;

  const line = (
    text: string | null | undefined,
    color: Color = null,
    lines = 1,
    size = 15,
    soft = false,
  ) =>
    text ? (
      <Text
        modifiers={[font({ size }), lineLimit(lines), ...(soft ? [secondary] : colorMods(color))]}
      >
        {text}
      </Text>
    ) : null;

  const big = (text: string, color: Color = null, size = 26, lines = 1) => (
    <Text
      modifiers={[
        font({ size, weight: "bold" }),
        monospacedDigit(),
        contentTransition("numericText", { countsDown: true }),
        lineLimit(lines),
        minimumScaleFactor(0.6),
        allowsTightening(true),
        layoutPriority(1),
        ...colorMods(color),
      ]}
    >
      {text}
    </Text>
  );

  // #966: unit values carry no leading zero (`1 h 5 min`, `9 min`, `9 s`); the last five minutes use
  // colon notation (`4:05`). The native timer drops the seconds in Always-On and fits its width. Any
  // lower bound before now renders the same time left. Times are blue, or red when urgent; `null`
  // is Always-On, which has no accents.
  const countdown = (
    to: string,
    {
      size,
      color,
      weight = "semibold",
      form = "full",
    }: {
      size: number;
      color: Color;
      weight?: "semibold" | "bold";
      form?: "full" | "short";
    },
  ) => {
    const upper = new Date(to);
    if (!Number.isFinite(upper.getTime())) return null;
    return (
      <Text
        timerInterval={{ lower: new Date(upper.getTime() - 604_800_000), upper }}
        countsDown
        compactCountdown={form}
        compactCountdownSize={size}
        compactCountdownWeight={weight}
        modifiers={[lineLimit(1), minimumScaleFactor(0.6), ...colorMods(color)]}
      />
    );
  };

  // "{time} left", "Quedan {time}": the words around a value that ticks on its own.
  // They keep their own width: offered less, they shrank beside a timer of the same size.
  const around = (
    template: string,
    value: View,
    {
      size,
      weight = "regular",
      color = [],
    }: {
      size: number;
      weight?: "regular" | "medium" | "bold";
      color?: Modifier[];
    },
  ) => {
    const word = (text: string) =>
      text ? (
        <Text
          modifiers={[
            font({ size, weight }),
            lineLimit(1),
            fixedSize({ horizontal: true, vertical: false }),
            ...color,
          ]}
        >
          {text}
        </Text>
      ) : null;
    // Not destructured: Babel may turn that into a helper this runtime does not have.
    const parts = template.split("{time}").map((part) => part.trim());
    return (
      <HStack alignment="firstTextBaseline" spacing={Math.round(size / 4)}>
        {word(parts[0] ?? "")}
        {value}
        {word(parts[1] ?? "")}
      </HStack>
    );
  };
  /** "Starts in 12 min", "52 min left". Without its words a time says nothing: neither is shown. */
  const countdownLine = (template: string | undefined, to: string, color: Color) => {
    const value = countdown(to, { size: 15, color });
    return template && value ? around(template, value, { size: 15 }) : null;
  };

  const islandCountdown = (to: string, color: Color = island.blue) =>
    countdown(to, { size: 12, form: "short", color }) ?? <Text> </Text>;

  const barMods = (color: Color) => [tint(color ?? neutral), labelsHidden()];
  const bar = (share: number | null, color: Color) =>
    share === null ? null : <ProgressView value={share} modifiers={barMods(color)} />;
  const timeBar = (from: string | null, to: string, color: Color) => {
    const lower = new Date(from ?? Number.NaN);
    const upper = new Date(to);
    return lower.getTime() < upper.getTime() ? (
      <ProgressView
        timerInterval={{ lower, upper }}
        countsDown={false}
        modifiers={barMods(color)}
      />
    ) : null;
  };

  // A sentence: a small line, the big one, a line of detail and one bar.
  const sentenceCard = (
    parts: { top: View; side?: View; big: View; detail?: View; bar?: View; tight?: boolean },
    modifiers: Modifiers,
  ) => (
    <VStack alignment="leading" spacing={2} modifiers={modifiers}>
      {parts.side ? (
        <HStack spacing={12}>
          {parts.top}
          <Spacer />
          {parts.side}
        </HStack>
      ) : (
        parts.top
      )}
      {parts.big}
      {parts.detail}
      {parts.bar ? (
        <VStack modifiers={[padding({ top: parts.tight ? 2 : 6 })]}>{parts.bar}</VStack>
      ) : null}
    </VStack>
  );

  const digits = (value: string, size: number, color: Color = null, smallest = 0.6) => (
    <Text
      modifiers={[
        font({ size, weight: "bold" }),
        monospacedDigit(),
        contentTransition("numericText"),
        lineLimit(1),
        minimumScaleFactor(smallest),
        ...colorMods(color),
      ]}
    >
      {value}
    </Text>
  );
  const gauge = (share: number, side: number, color: Color) => (
    <Gauge
      value={share}
      modifiers={[
        gaugeStyle("circularCapacity"),
        tint(color ?? neutral),
        scaleEffect(side / 60),
        frame({ width: side, height: side }),
      ]}
    />
  );
  const glyph = (symbol: SFSymbol, size: number, color: Color = island.blue) => (
    <Image systemName={symbol} size={size} modifiers={colorMods(color)} />
  );

  // #966
  const semibold = (text: string, size: number, color: Color, smallest = 0.6) => (
    <Text
      modifiers={[
        font({ size, weight: "semibold" }),
        monospacedDigit(),
        lineLimit(1),
        minimumScaleFactor(smallest),
        ...colorMods(color),
      ]}
    >
      {text}
    </Text>
  );
  /**
   * A time that does not tick, its number over its unit: `12` over `min`. Neither may shrink: each
   * is offered half the height, and the number would end up as small as the unit. In the island, its
   * rounded corner cuts the end of the unit any closer to the edge.
   */
  const stackedTime = (value: string, name: string, size: number, color: Color) => (
    <VStack spacing={-2} modifiers={size > 20 ? [] : [padding({ trailing: 3 })]}>
      {digits(value, size, color, 1)}
      {semibold(name, size > 20 ? 14 : 9, color, 1)}
    </VStack>
  );

  // The watch: three lines and a ring around the symbol, the time elapsed or the people counted.
  // The name is cut before the time is. #1885 does not apply: a called team has its own card.
  const watchCard = (parts: {
    title: string;
    status: string | null | undefined;
    statusColor?: Color;
    time: View;
    symbol: SFSymbol;
    color: Color;
    progress: number | { from: string | null; to: string } | null;
  }) => {
    const { progress, color } = parts;
    const lower = new Date(typeof progress === "object" ? (progress?.from ?? Number.NaN) : 0);
    const upper = new Date(typeof progress === "object" ? (progress?.to ?? Number.NaN) : 0);
    const mods = [
      progressViewStyle("circular"),
      ...barMods(color),
      frame({ width: 52, height: 52 }),
    ];
    return (
      <HStack alignment="center" spacing={6} modifiers={watchMods}>
        <VStack
          alignment="leading"
          spacing={0}
          modifiers={[frame({ maxWidth: 10000, alignment: "leading" }), minimumScaleFactor(0.8)]}
        >
          <Text
            modifiers={[
              font({ size: 17, weight: "bold" }),
              lineLimit(1),
              minimumScaleFactor(0.6),
              allowsTightening(true),
            ]}
          >
            {parts.title}
          </Text>
          {line(parts.status, parts.statusColor)}
          {parts.time}
        </VStack>
        <ZStack modifiers={[frame({ width: 52, height: 52 })]}>
          {lower.getTime() < upper.getTime() ? (
            <ProgressView timerInterval={{ lower, upper }} countsDown={false} modifiers={mods} />
          ) : (
            <ProgressView value={typeof progress === "number" ? progress : 0} modifiers={mods} />
          )}
          {glyph(parts.symbol, 24, color ?? neutral)}
        </ZStack>
      </HStack>
    );
  };
  const watchTime = (to: string, color: Color) =>
    countdown(to, { size: 18, weight: "bold", color });

  const scanButton = (destination: string, label: string, reduced: boolean, side: number) => (
    <Link destination={destination} modifiers={[accessibilityLabel(label)]}>
      <HStack
        modifiers={[
          frame({ width: side, height: side, alignment: "center" }),
          background(reduced ? reducedFill : "#0066CC", { shape: "circle" }),
        ]}
      >
        <Image systemName="wave.3.right" color="#FFFFFF" size={Math.round(side * 0.42)} />
      </HStack>
    </Link>
  );

  const bannerMods = [frame({ maxWidth: 10000, alignment: "leading" }), padding({ all: 14 })];
  const bottomMods = [
    frame({ maxWidth: 10000, alignment: "leading" }),
    padding({ horizontal: 8, bottom: 6 }),
  ];
  const watchMods = [
    frame({ maxWidth: 10000, alignment: "leading" }),
    padding({ horizontal: 10, vertical: 4 }),
  ];

  // H59, H25: an activity as its audience sees it, on every surface. Whoever can scan it sees this
  // same card until it starts.
  const eventLayout = (
    item: {
      name: string;
      location: string | null;
      startsAt: string;
      endsAt: string;
      labels: { startsIn?: string; endsIn?: string; startTime?: string; startsInShort?: string };
    },
    { symbol, live, reduced }: { symbol: SFSymbol; live: boolean; reduced: boolean },
  ) => {
    const { labels } = item;
    const target = live ? item.endsAt : item.startsAt;
    const label = live ? labels.endsIn : labels.startsIn;
    const context = [item.location, labels.startTime].filter(Boolean).join(", ");
    const longName = item.name.length > 26;
    // The bar takes the expanded island to its height limit, where iOS shrinks the name: it gives up
    // the air over it, and a two-line name also the rest of the air and some of its size.
    const full = live && longName;
    const card = (accent: Color, modifiers: Modifiers, tight = false) =>
      sentenceCard(
        {
          top: small(context),
          big: big(item.name, null, longName ? (tight ? 17 : 20) : 26, longName ? 2 : 1),
          detail: countdownLine(label && `${label} {time}`, target, accent),
          bar: live ? timeBar(item.startsAt, item.endsAt, accent) : null,
          tight,
        },
        modifiers,
      );
    const watchAccent = reduced ? null : island.blue;
    const time = watchTime(target, watchAccent);
    // "In" tells it from a time left. From an hour up there is no room for it.
    const soon = !live && new Date(target).getTime() - Date.now() < 3_600_000;
    return capped({
      banner: card(reduced ? null : lock.blue, bannerMods),
      bannerSmall: watchCard({
        title: item.name,
        status: item.location,
        time:
          soon && labels.startsInShort
            ? around(labels.startsInShort, time, { size: 18, weight: "bold" })
            : time,
        symbol,
        color: watchAccent,
        progress: live ? { from: item.startsAt, to: item.endsAt } : null,
      }),
      compactLeading: glyph(symbol, 15),
      compactTrailing: islandCountdown(target),
      minimal: glyph(symbol, 20),
      expandedLeading: full
        ? islandSide(glyph(symbol, 18), "leading")
        : islandMark(glyph(symbol, 18)),
      expandedTrailing: <Text> </Text>,
      expandedBottom: full
        ? card(
            island.blue,
            [
              frame({ maxWidth: 10000, alignment: "leading" }),
              padding({ horizontal: 8, bottom: 1 }),
            ],
            true,
          )
        : card(island.blue, bottomMods, live),
    });
  };

  // H22, H24, H25: a scoreboard for whoever scans, on every surface: the count in its ring, what it
  // counts, the time left and Scan. Until the count is known the ring is empty, around the symbol.
  const scoreLayout = (item: {
    title: string;
    symbol: SFSymbol;
    count: unknown;
    total: unknown;
    place: string | null;
    labels: { noun: string; ofPeople?: string | null; ofTotal?: string | null };
    timeLeft: string | undefined;
    endsAt: string;
    scanUrl: string;
    scanLabel: string | undefined;
    reduced: boolean;
  }) => {
    const whole = (value: unknown) =>
      typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
    const counted = item.count !== null;
    const count = whole(item.count);
    const total = whole(item.total);
    const share = counted && total ? Math.min(1, count / total) : null;

    const ring = (side: number, color: Color) => (
      <ZStack modifiers={[frame({ width: side, height: side })]}>
        {gauge(share ?? 0, side, color)}
        <VStack modifiers={[frame({ width: Math.round(side * 0.7) })]}>
          {counted
            ? digits(String(count), Math.round(side * 0.28))
            : glyph(item.symbol, Math.round(side * 0.34), color)}
        </VStack>
      </ZStack>
    );
    const { noun, ofPeople, ofTotal } = item.labels;
    const facts = (accent: Color) => (
      <VStack
        alignment="leading"
        spacing={1}
        modifiers={[frame({ maxWidth: 10000, alignment: "leading" })]}
      >
        <Text modifiers={[font({ size: 17, weight: "semibold" }), lineLimit(2)]}>{item.title}</Text>
        {line(counted ? (ofPeople ?? noun) : item.place)}
        {countdownLine(item.timeLeft, item.endsAt, accent)}
      </VStack>
    );
    const card = (figure: View, factsView: View, action: View, modifiers: Modifiers) => (
      <HStack alignment="center" spacing={14} modifiers={modifiers}>
        {figure}
        {factsView}
        {action}
      </HStack>
    );
    const accent = item.reduced ? null : lock.blue;
    const watchAccent = item.reduced ? null : island.blue;
    const outOf = ofTotal ?? ofPeople;
    const scan = item.scanLabel ? scanButton(item.scanUrl, item.scanLabel, item.reduced, 52) : null;
    const known = `${count}/${total}`;
    return capped({
      banner: card(ring(76, accent), facts(accent), scan, bannerMods),
      bannerSmall: watchCard({
        title: item.title,
        status: counted
          ? `${count} ${outOf ?? `${noun.charAt(0).toLowerCase()}${noun.slice(1)}`}`
          : item.place,
        time: watchTime(item.endsAt, watchAccent),
        symbol: item.symbol,
        color: watchAccent,
        progress: share,
      }),
      compactLeading: glyph(item.symbol, 15),
      // `142/180`, or the count alone where that does not fit.
      compactTrailing: counted
        ? digits(total && known.length <= 7 ? known : String(count), 12)
        : islandCountdown(item.endsAt),
      minimal: share !== null ? gauge(share, 28, island.blue) : glyph(item.symbol, 20),
      expandedLeading: islandSide(ring(56, island.blue), "leading"),
      expandedTrailing: islandSide(scan ?? glyph(item.symbol, 24), "trailing"),
      expandedBottom: card(null, facts(island.blue), null, bottomMods),
    });
  };

  // A newer, incompatible props shape (`v` bumped) lands here.
  const fallback = (name: unknown, symbolName: SFSymbol) => {
    const title = (
      <Text modifiers={[font({ size: 15, weight: "semibold" }), lineLimit(1)]}>
        {typeof name === "string" ? name : ""}
      </Text>
    );
    const symbol = <Image systemName={symbolName} color={island.blue} size={15} />;
    return {
      banner: (
        <VStack alignment="leading" modifiers={bannerMods}>
          {title}
        </VStack>
      ),
      bannerSmall: <VStack modifiers={[padding({ all: 8 })]}>{title}</VStack>,
      compactLeading: symbol,
      compactTrailing: <Text> </Text>,
      minimal: symbol,
      expandedLeading: symbol,
      expandedTrailing: <Text> </Text>,
      expandedBottom: <VStack modifiers={[padding({ horizontal: 8 })]}>{title}</VStack>,
    };
  };

  return {
    around,
    bannerMods,
    bar,
    big,
    bottomMods,
    capped,
    colorMods,
    countdown,
    countdownLine,
    digits,
    eventLayout,
    fallback,
    gauge,
    glyph,
    island,
    islandCountdown,
    islandMark,
    islandSide,
    line,
    lock,
    neutral,
    scoreLayout,
    secondary,
    semibold,
    sentenceCard,
    small,
    stackedTime,
    timeBar,
    watchCard,
    watchMods,
    watchTime,
  };
};

/** H26: injected as data, since the extension cannot import the shared table. */
const KIND_SYMBOLS = Object.fromEntries(
  ACTIVITY_KINDS.map((kind) => [kind, activityKind(kind).symbol as SFSymbol]),
);

export type LiveActivityKit = ReturnType<typeof liveActivityKit> & {
  kindSymbols: Record<string, SFSymbol | undefined>;
};

type KitLayout<P, R> = (props: P, environment: LiveActivityEnvironment, kit: LiveActivityKit) => R;

/**
 * Both arguments are already source text by the time this runs (the `'widget'`
 * Babel transform replaced the functions), so composing them is string
 * concatenation. The result is the single-function source the extension expects.
 */
export function withLiveActivityKit<P, R>(
  layout: KitLayout<P, R>,
): (props: P, environment: LiveActivityEnvironment) => R {
  const kit = `Object.assign((${liveActivityKit})(),{kindSymbols:${JSON.stringify(KIND_SYMBOLS)}})`;
  return `function(props,environment){return (${layout})(props,environment,${kit})}` as never;
}
