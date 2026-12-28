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
    compactTrailing: islandSlot(layout.compactTrailing as View, { width: 60, alignment: "center" }),
    minimal: islandSlot(layout.minimal as View, { width: 36, alignment: "center" }),
  });

  // Expanded leading/trailing sit beside the TrueDepth camera, in a region
  // the system sizes. Content that refuses its proposal (`fixedSize`) grows
  // past the region into the sensor housing (#1171), so nothing inside these
  // regions is fixed: text shrinks to the region, at a fixed type size like
  // the compact slots. 8 pt keeps labels off the island's curved corners.
  const islandSide = (view: View, edge: "leading" | "trailing") => (
    <VStack
      alignment={edge}
      modifiers={[
        padding({ [edge]: 8, top: 6 }),
        minimumScaleFactor(0.6),
        dynamicTypeSize("large"),
      ]}
    >
      {view}
    </VStack>
  );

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

  const line = (text: string | null | undefined, color: Color = null, lines = 1, size = 15) =>
    text ? (
      <Text modifiers={[font({ size }), lineLimit(lines), ...colorMods(color)]}>{text}</Text>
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

  // #966: unit values carry no leading zero (`1h 5m`, `9m`, `9s`); the last five minutes use colon
  // notation (`4:05`). The native timer drops the seconds in Always-On and fits its width. Any
  // lower bound before now renders the same time left.
  const countdown = (
    to: string,
    {
      size,
      color = null,
      weight = "semibold",
      form = "full",
    }: {
      size: number;
      color?: Color;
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
      inset = 0,
    }: {
      size: number;
      weight?: "regular" | "medium" | "bold";
      color?: Modifier[];
      /** Space the value already leaves before itself, as the native countdown does. */
      inset?: number;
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
      <HStack alignment="firstTextBaseline" spacing={Math.round(size / 4) - (parts[0] ? inset : 0)}>
        {word(parts[0] ?? "")}
        {value}
        {word(parts[1] ?? "")}
      </HStack>
    );
  };
  /** "Starts in 12m", "Ends in 1h 5m". */
  const countdownLine = (label: string | undefined, to: string, size = 15) => {
    const value = countdown(to, { size });
    return label && value ? around(`${label} {time}`, value, { size, inset: 2 }) : value;
  };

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
    parts: { top: View; side?: View; big: View; detail?: View; bar?: View },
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
      {parts.bar ? <VStack modifiers={[padding({ top: 6 })]}>{parts.bar}</VStack> : null}
    </VStack>
  );

  // A scoreboard: the figure, what it counts, and the action.
  const facts = (title: string, detail: View, note: View) => (
    <VStack
      alignment="leading"
      spacing={1}
      modifiers={[frame({ maxWidth: 10000, alignment: "leading" })]}
    >
      <Text modifiers={[font({ size: 17, weight: "semibold" }), lineLimit(2)]}>{title}</Text>
      {detail}
      {note}
    </VStack>
  );
  const scoreCard = (parts: { figure: View; facts: View; action: View }, modifiers: Modifiers) => (
    <HStack alignment="center" spacing={14} modifiers={modifiers}>
      {parts.figure}
      {parts.facts}
      {parts.action}
    </HStack>
  );

  const digits = (value: string, size: number, color: Color = null) => (
    <Text
      modifiers={[
        font({ size, weight: "bold" }),
        monospacedDigit(),
        contentTransition("numericText"),
        lineLimit(1),
        minimumScaleFactor(0.6),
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
  const ring = (value: number, share: number, side: number, color: Color) => (
    <ZStack modifiers={[frame({ width: side, height: side })]}>
      {gauge(share, side, color)}
      <VStack modifiers={[frame({ width: Math.round(side * 0.7) })]}>
        {digits(String(value), Math.round(side * 0.28))}
      </VStack>
    </ZStack>
  );
  /** A big number over its unit, where there is no share to draw. */
  const tile = (value: View, side: number, reduced: boolean) => (
    <VStack
      spacing={0}
      modifiers={[
        padding({ horizontal: 6 }),
        frame({ width: side, height: side }),
        foregroundStyle("#FFFFFF"),
        background(reduced ? reducedFill : "#0B4F9E", {
          shape: "roundedRectangle",
          cornerRadius: Math.round(side * 0.24),
        }),
      ]}
    >
      {value}
    </VStack>
  );
  const countTile = (value: number, unit: string | undefined, side: number, reduced: boolean) =>
    tile(
      <VStack spacing={0}>
        {digits(String(value), Math.round(side * 0.34))}
        {unit ? (
          <Text modifiers={[font({ size: 11 }), lineLimit(1), minimumScaleFactor(0.6)]}>
            {unit}
          </Text>
        ) : null}
      </VStack>,
      side,
      reduced,
    );
  const countdownTile = (to: string, side: number, reduced: boolean) =>
    tile(countdown(to, { size: Math.round(side * 0.27), form: "short" }), side, reduced);

  /** The compact island's figure: `142/180`, or the count alone where that does not fit. */
  const ratio = (count: number, total: number | null) => {
    const full = `${count}/${total}`;
    return digits(total && full.length <= 7 ? full : String(count), 12);
  };

  // #966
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
    padding({ horizontal: 10, vertical: 8 }),
    dynamicTypeSize({ max: "xLarge" }),
  ];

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
    countTile,
    countdown,
    countdownLine,
    countdownTile,
    digits,
    facts,
    fallback,
    gauge,
    island,
    islandSide,
    line,
    lock,
    neutral,
    ratio,
    ring,
    scanButton,
    scoreCard,
    secondary,
    sentenceCard,
    small,
    timeBar,
    watchMods,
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
