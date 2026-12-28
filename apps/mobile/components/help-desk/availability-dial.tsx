import { Fragment, useRef, useState } from "react";
import { Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Path } from "react-native-svg";
import { useInk } from "@/components/form-ink";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView } from "@/components/symbol";
import {
  DAWN,
  type DialDay,
  DUSK,
  type Edge,
  follow,
  type Held,
  HOUR,
  heldAt,
  isAllDay,
  LAP,
  lapped,
  MARGIN,
  roomFor,
  STEP,
  type Stretch,
  SWEEP,
  settled,
  TURN,
  without,
  withStretch,
} from "@/lib/availability-dial";
import { formatEventTime } from "@/lib/event-time";
import { haptic } from "@/lib/haptics";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { scheduleDurationLabel } from "@/lib/schedule";
import { colors, radius, space, type } from "@/theme";

const CLOCK = { hour: "2-digit", minute: "2-digit" } as const;
const TROUGH = 48;
/** Room left round a stretch, so the hour it covers still shows as day or night. */
const RIM = 5;
const BAND = TROUGH - 2 * RIM;
const GRIP = BAND - 6;
/** Around the trough and around an edge: a finger never lands exactly on either. */
const SLOP = 20;
const EDGE_REACH = 34;
const GRIP_TINT = 0.12;
/** How far the two grips of a whole day lean towards each other. */
const JOINED_SHIFT = MARGIN * 0.45;
const SETTLE = { duration: 160 };
/** Clear of the trough and of the numbers inside it. */
const READING_INSET = TROUGH + 26;
/** The height all the stretches of a day share, one under another. */
const READING_ROWS = 120;
const HOURS = Array.from({ length: 25 }, (_, hour) => hour);
const AnimatedPath = Animated.createAnimatedComponent(Path);

interface Face {
  size: number;
  band: number;
  radius: number;
}

const faceOf = (size: number, band: number): Face => ({ size, band, radius: (size - band) / 2 });

/** From the top, in degrees. `after` is time since the midnight that opens the day. */
function angleOf(after: number): number {
  "worklet";
  return (360 - SWEEP) / 2 + (after / TURN) * SWEEP;
}

function pointAt({ size, radius }: Face, after: number, reach = radius) {
  "worklet";
  const angle = ((angleOf(after) - 90) * Math.PI) / 180;
  return { x: size / 2 + reach * Math.cos(angle), y: size / 2 + reach * Math.sin(angle) };
}

/** Beside midnight's line, before 0:00 on one hand and after 24:00 on the other. */
function afterAt(size: number, x: number, y: number): number {
  "worklet";
  const angle = (Math.atan2(x - size / 2, size / 2 - y) * 180) / Math.PI;
  return (((angle < 0 ? angle + 360 : angle) - (360 - SWEEP) / 2) / SWEEP) * TURN;
}

/** What a length along the ring is worth in time. */
function timeOf({ radius }: Face, length: number): number {
  "worklet";
  return (length / (2 * Math.PI * radius)) * LAP;
}

/** In two halves, since a single arc cannot close a ring. */
function arcPath(face: Face, from: number, to: number): string {
  "worklet";
  if (to <= from) return "";
  const [a, b, c] = [from, (from + to) / 2, to].map((after) => pointAt(face, after));
  const curve = `A${face.radius} ${face.radius} 0 0 1`;
  return `M${a.x} ${a.y}${curve} ${b.x} ${b.y}${curve} ${c.x} ${c.y}`;
}

function useDialColors() {
  const ink = useInk();
  const onWash = ink.scheme === "dark";
  return {
    label: ink.label,
    secondary: ink.secondaryLabel,
    dots: ink.tertiaryLabel,
    trough: onWash ? colors.onBackdropWell : colors.quietAction,
    stretch: onWash ? colors.onBackdrop : colors.accent,
    mark: onWash ? colors.onBackdropInverse : colors.accentText,
  };
}

/** How much of the light goes at a time, so night falls instead of starting at a cut. */
const DUSK_STEPS = Array.from({ length: 10 }, (_, index) => (index / 9 - 0.5) * 2 * HOUR);

/** A length of the ring as one shape, its ends round or straight. */
function bandPath(face: Face, from: number, to: number, round: { start: boolean; end: boolean }) {
  if (to <= from) return "";
  const half = face.band / 2;
  const [near, far] = [face.radius - half, face.radius + half];
  const at = (after: number, reach: number) => {
    const { x, y } = pointAt(face, after, reach);
    return `${x} ${y}`;
  };
  const middle = (from + to) / 2;
  const cap = (rounded: boolean, end: string) =>
    rounded ? `A${half} ${half} 0 0 1 ${end}` : `L${end}`;
  return [
    `M${at(from, far)}`,
    `A${far} ${far} 0 0 1 ${at(middle, far)}A${far} ${far} 0 0 1 ${at(to, far)}`,
    cap(round.end, at(to, near)),
    `A${near} ${near} 0 0 0 ${at(middle, near)}A${near} ${near} 0 0 0 ${at(from, near)}`,
    `${cap(round.start, at(from, far))}Z`,
  ].join("");
}

/**
 * Where somebody can help, night darker. It ends where an edge stops, round like the edge; a whole
 * day has no ends left to show. Where nobody can help there is none, only a dot an hour.
 */
function Trough({ day, face, small = false }: { day: DialDay; face: Face; small?: boolean }) {
  const ink = useDialColors();
  const [open, close] = [day.floor - day.turn, day.ceiling - day.turn];
  const closed = HOURS.filter((hour) => hour * HOUR < open - MARGIN);
  const whole = day.stretches.some((stretch) => isAllDay(day, stretch));
  const shade = { fill: "none", stroke: ink.trough, strokeWidth: face.band };
  const step = 1 / DUSK_STEPS.length;
  const night = (by: number) =>
    whole ? (
      <Path
        key={by}
        d={arcPath(face, DUSK + by, LAP + DAWN + by)}
        {...shade}
        strokeOpacity={step}
      />
    ) : (
      <Fragment key={by}>
        <Path
          d={bandPath(face, open, Math.min(close, DAWN + by), { start: true, end: false })}
          fill={ink.trough}
          fillOpacity={step}
        />
        <Path
          d={bandPath(face, Math.max(open, DUSK + by), close, {
            start: open >= DUSK + by,
            end: true,
          })}
          fill={ink.trough}
          fillOpacity={step}
        />
      </Fragment>
    );
  return (
    <>
      {closed.map((hour) => {
        const { x, y } = pointAt(face, hour * HOUR);
        return <Circle key={hour} cx={x} cy={y} r={small ? 0.75 : 2} fill={ink.dots} />;
      })}
      {whole ? (
        <Circle cx={face.size / 2} cy={face.size / 2} r={face.radius} {...shade} />
      ) : (
        <Path d={bandPath(face, open, close, { start: !small, end: !small })} fill={ink.trough} />
      )}
      {small ? null : DUSK_STEPS.map(night)}
    </>
  );
}

const SMALL_FACE = faceOf(34, 8);

/** H62: a day at a glance, for choosing it. */
export function DayRing({ day }: { day: DialDay }) {
  const ink = useDialColors();
  const { size } = SMALL_FACE;
  return (
    <View accessible={false} pointerEvents="none">
      <Svg width={size} height={size}>
        <Trough day={day} face={SMALL_FACE} small />
        {day.stretches.map(({ start, end }) => (
          <Path
            key={start}
            d={
              isAllDay(day, { start, end })
                ? arcPath(SMALL_FACE, -MARGIN, TURN + MARGIN)
                : arcPath(SMALL_FACE, start - day.turn, end - day.turn)
            }
            fill="none"
            stroke={ink.stretch}
            strokeLinecap="round"
            strokeWidth={4}
          />
        ))}
      </Svg>
    </View>
  );
}

/** The stretch under the finger, moved on the UI thread. */
interface Live {
  start: SharedValue<number>;
  end: SharedValue<number>;
}

function StretchArc({
  stretch,
  turn,
  face,
  live,
  whole,
}: {
  stretch: Stretch;
  turn: number;
  face: Face;
  live: Live | null;
  whole: boolean;
}) {
  const ink = useDialColors();
  // A whole day closes over the opening, and its two grips become one.
  const joined = useDerivedValue(() => withTiming(whole ? 1 : 0, SETTLE));
  const band = useAnimatedProps(() => {
    const start = (live ? live.start.value : stretch.start) - turn;
    const end = (live ? live.end.value : stretch.end) - turn;
    const over = MARGIN * joined.value;
    return { d: arcPath(face, start - over, end + over) };
  });
  // Between the grips, turning with the stretch: what tells the eye that it moves whole.
  const grooves = useAnimatedProps(() => {
    const clear = timeOf(face, GRIP / 2 + 6);
    const start = (live ? live.start.value : stretch.start) - turn;
    const end = (live ? live.end.value : stretch.end) - turn;
    const over = JOINED_SHIFT * joined.value;
    return { d: arcPath(face, start - over + clear, end + over - clear) };
  });
  const grip = useAnimatedProps(() => ({ strokeOpacity: GRIP_TINT * joined.value }));
  return (
    <>
      <AnimatedPath
        animatedProps={band}
        fill="none"
        stroke={ink.stretch}
        strokeLinecap="round"
        strokeWidth={BAND}
      />
      <AnimatedPath
        animatedProps={grooves}
        fill="none"
        stroke={ink.mark}
        strokeDasharray={[2, 5]}
        strokeOpacity={0.13}
        strokeWidth={12}
      />
      <AnimatedPath
        animatedProps={grip}
        d={arcPath(face, TURN + JOINED_SHIFT, LAP - JOINED_SHIFT)}
        fill="none"
        stroke={ink.mark}
        strokeLinecap="round"
        strokeWidth={GRIP}
      />
    </>
  );
}

function Handle({
  edge,
  stretch,
  day,
  face,
  live,
  lifted,
  whole,
  canMove,
  onNudge,
}: {
  edge: Edge;
  stretch: Stretch;
  day: DialDay;
  face: Face;
  live: Live | null;
  lifted: boolean;
  whole: boolean;
  canMove: (by: number) => boolean;
  onNudge: (by: number) => void;
}) {
  const { t, language } = useLocale();
  const ink = useDialColors();
  const at = stretch[edge];
  const { turn } = day;
  const joined = useDerivedValue(() => withTiming(whole ? 1 : 0, SETTLE));
  const place = useAnimatedStyle(() => {
    const lean = (edge === "start" ? -1 : 1) * JOINED_SHIFT * joined.value;
    const after = (live ? live[edge].value : at) - turn + lean;
    const { x, y } = pointAt(face, after);
    return {
      transform: [
        { translateX: x - TROUGH / 2 },
        { translateY: y - TROUGH / 2 },
        { rotate: `${angleOf(after)}deg` },
      ],
    };
  });
  const press = useAnimatedStyle(() => ({
    opacity: withTiming(lifted ? 0.26 : whole ? 0 : GRIP_TINT, SETTLE),
  }));
  return (
    <Animated.View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={`${day.label}, ${t(edge === "start" ? "helpStart" : "helpEnd")}`}
      accessibilityValue={{ text: clockOf(lastMinute(day, at), language) }}
      accessibilityActions={[
        ...(canMove(STEP) ? [{ name: "increment" }] : []),
        ...(canMove(-STEP) ? [{ name: "decrement" }] : []),
      ]}
      onAccessibilityAction={({ nativeEvent }) =>
        onNudge(nativeEvent.actionName === "increment" ? STEP : -STEP)
      }
      style={[
        {
          alignItems: "center",
          height: TROUGH,
          justifyContent: "center",
          left: 0,
          position: "absolute",
          top: 0,
          width: TROUGH,
        },
        place,
      ]}
    >
      <Animated.View
        style={[
          {
            backgroundColor: ink.mark,
            borderRadius: GRIP / 2,
            height: GRIP,
            position: "absolute",
            width: GRIP,
          },
          press,
        ]}
      />
      <View style={{ flexDirection: "row", gap: 4 }}>
        {(["left", "right"] as const).map((side) => (
          <View
            key={side}
            style={{ backgroundColor: ink.mark, borderRadius: radius.full, height: 12, width: 2 }}
          />
        ))}
      </View>
    </Animated.View>
  );
}

/**
 * H62: the hours of one day on a clock, drawn and dragged here so iOS and Android behave alike. It
 * holds one day, from midnight to midnight, however far the finger goes round. `onSettle` follows the finger
 * leaving, so a drag is saved once.
 */
export function AvailabilityDial({
  day,
  size,
  onChange,
  onSettle,
}: {
  day: DialDay;
  size: number;
  onChange: (day: DialDay) => void;
  onSettle: (day: DialDay) => void;
}) {
  const { t, language } = useLocale();
  const face = faceOf(size, TROUGH);
  // The held stretch follows the shared values until it has settled, which outlasts the finger.
  const [moving, setMoving] = useState<number | null>(null);
  const [held, setHeld] = useState<Held | null>(null);
  const latest = useRef(day);
  latest.current = day;

  const start = useSharedValue(0);
  const end = useSharedValue(0);
  const live: Live = { start, end };
  const grabbed = useSharedValue<{ held: Held; room: [number, number] } | null>(null);
  const landed = useSharedValue<Stretch>({ start: 0, end: 0 });
  const finger = useSharedValue(0);
  const wanted = useSharedValue(0);

  function grab(taken: Held) {
    setMoving(taken.index);
    setHeld(taken);
    void haptic("light");
  }

  function step({ index, part }: Held, stretch: Stretch, stopped: boolean) {
    latest.current = withStretch(latest.current, index, stretch);
    onChange(latest.current);
    const after = stretch[part === "end" ? "end" : "start"] - day.turn;
    if (stopped) void haptic("rigid");
    // The hour a working day begins is felt apart from the rest.
    else if (after === DAWN) void haptic("medium");
    else if (after % (HOUR / 2) === 0) void haptic("selection");
  }

  function release(index: number) {
    setHeld(null);
    const last = latest.current.stretches[index];
    const next = settled(latest.current);
    // In order again, the held stretch may have another place, or none once joined to another.
    const place = next.stretches.findIndex(
      (item) => item.start === last.start && item.end === last.end,
    );
    setMoving(place < 0 ? null : place);
    onSettle(next);
  }

  const pan = Gesture.Pan()
    .manualActivation(true)
    .maxPointers(1)
    // Taken on touch-down, before the page can scroll; anywhere else the page keeps the touch.
    .onTouchesDown((event, manager) => {
      const touch = event.allTouches[0];
      const away = Math.hypot(touch.x - size / 2, touch.y - size / 2);
      const at = afterAt(size, touch.x, touch.y);
      const taken =
        Math.abs(away - face.radius) <= TROUGH / 2 + SLOP
          ? heldAt(day.stretches, day.turn + at, timeOf(face, EDGE_REACH))
          : null;
      if (!taken) {
        manager.fail();
        return;
      }
      const stretch = day.stretches[taken.index];
      grabbed.value = { held: taken, room: roomFor(day, taken.index) };
      landed.value = stretch;
      finger.value = at;
      wanted.value = taken.part === "end" ? stretch.end : stretch.start;
      start.value = stretch.start;
      end.value = stretch.end;
      manager.activate();
      runOnJS(grab)(taken);
    })
    .onUpdate(({ x, y }) => {
      const active = grabbed.value;
      if (!active) return;
      const { held: taken, room } = active;
      const at = afterAt(size, x, y);
      const turned = at - finger.value;
      const by = turned - Math.round(turned / LAP) * LAP;
      finger.value = at;
      wanted.value = lapped(room, wanted.value + by);
      const next = follow(room, taken.part, wanted.value, landed.value);
      start.value = next.drawn.start;
      end.value = next.drawn.end;
      if (next.landed.start !== landed.value.start || next.landed.end !== landed.value.end) {
        landed.value = next.landed;
        runOnJS(step)(taken, next.landed, next.stopped);
      }
    })
    .onFinalize(() => {
      const active = grabbed.value;
      if (!active) return;
      grabbed.value = null;
      // Before the timing: with nowhere left to go it ends at once, and must be the last word.
      runOnJS(release)(active.held.index);
      start.value = withTiming(landed.value.start, SETTLE);
      end.value = withTiming(landed.value.end, SETTLE, (finished) => {
        if (finished) runOnJS(setMoving)(null);
      });
    });

  const nudged = (index: number, edge: Edge, by: number) =>
    follow(roomFor(day, index), edge, day.stretches[index][edge] + by, day.stretches[index]).landed;

  const reading = {
    alignItems: "center",
    bottom: READING_INSET,
    justifyContent: "center",
    left: READING_INSET,
    position: "absolute",
    right: READING_INSET,
    top: READING_INSET,
  } as const;
  return (
    <GestureDetector gesture={pan}>
      <View collapsable={false} testID="availability-dial" style={{ height: size, width: size }}>
        <View accessible={false} pointerEvents="none">
          <Svg width={size} height={size}>
            <Trough day={day} face={face} />
            {day.stretches.map((stretch, index) => (
              <StretchArc
                // biome-ignore lint/suspicious/noArrayIndexKey: by place in the day, since its hours change while it is held.
                key={index}
                stretch={stretch}
                turn={day.turn}
                face={face}
                live={moving === index ? live : null}
                whole={isAllDay(day, stretch)}
              />
            ))}
          </Svg>
        </View>
        <Numbers day={day} face={face} />
        <View
          accessible
          accessibilityLabel={`${day.label}, ${readingOf(day, language, t).join(", ")}`}
          pointerEvents="none"
          style={reading}
        />
        <View pointerEvents="box-none" style={reading}>
          <Reading day={day} held={held} onRemove={(index) => onSettle(without(day, index))} />
        </View>
        {day.stretches.flatMap((stretch, index) =>
          (["start", "end"] as const).map((edge) => (
            <Handle
              // biome-ignore lint/suspicious/noArrayIndexKey: by place in the day, since its hours change while it is held.
              key={`${index}-${edge}`}
              edge={edge}
              stretch={stretch}
              day={day}
              face={face}
              live={moving === index ? live : null}
              lifted={held?.index === index && held.part === edge}
              whole={isAllDay(day, stretch)}
              canMove={(by) => nudged(index, edge, by)[edge] !== stretch[edge]}
              onNudge={(by) => {
                void haptic("selection");
                onSettle(settled(withStretch(day, index, nudged(index, edge, by))));
              }}
            />
          )),
        )}
      </View>
    </GestureDetector>
  );
}

const clockOf = (at: number, language: string) =>
  formatEventTime(new Date(at).toISOString(), language, CLOCK);
/** The last minute of a day stands for the midnight that closes it. */
const lastMinute = (day: DialDay, at: number) => (at === day.next ? at - 1 : at);

const hoursOf = (day: DialDay, { start, end }: Stretch, language: string) =>
  `${clockOf(start, language)} – ${clockOf(lastMinute(day, end), language)}`;

/** What a day says of itself. */
export function readingOf(day: DialDay, language: string, t: (key: MessageKey) => string) {
  if (day.stretches.length === 0) return [t("helpDayNone")];
  return day.stretches.map((stretch) =>
    isAllDay(day, stretch) ? t("helpDayAll") : hoursOf(day, stretch, language),
  );
}

/** Clear of the finger, in the middle. Nothing moves when an edge is taken: the rest dims. */
function Reading({
  day,
  held,
  onRemove,
}: {
  day: DialDay;
  held: Held | null;
  onRemove: (index: number) => void;
}) {
  const { t, language } = useLocale();
  const ink = useDialColors();
  const several = day.stretches.length > 1;
  const numerals = [
    several ? type.headline : type.title2,
    { color: ink.label, fontVariant: ["tabular-nums" as const], textAlign: "center" as const },
  ];
  // The dial reads itself out in one phrase.
  const unread = { accessibilityElementsHidden: true, importantForAccessibility: "no" } as const;
  if (day.stretches.length === 0) {
    return (
      <Text {...unread} maxFontSizeMultiplier={1} style={[numerals, { color: ink.secondary }]}>
        {t("helpDayNone")}
      </Text>
    );
  }
  const total = day.stretches.reduce((sum, { start, end }) => sum + end - start, 0);
  const opening = held?.part === "start" && day.floor > day.turn;
  return (
    <>
      {day.stretches.map((stretch, index) => {
        const tone = (edge: Edge) => ({
          color:
            !held || (held.index === index && (held.part === edge || held.part === "whole"))
              ? ink.label
              : ink.secondary,
        });
        return (
          <View
            // biome-ignore lint/suspicious/noArrayIndexKey: by place in the day, since its hours change while it is held.
            key={index}
            pointerEvents="box-none"
            style={{ alignItems: "center", flexDirection: "row" }}
          >
            <Text {...unread} maxFontSizeMultiplier={1} style={numerals}>
              <Text style={tone("start")}>{clockOf(stretch.start, language)}</Text>
              <Text style={{ color: ink.secondary }}> – </Text>
              <Text style={tone("end")}>{clockOf(lastMinute(day, stretch.end), language)}</Text>
            </Text>
            {several ? (
              <PressableFeedback
                accessibilityRole="button"
                accessibilityLabel={t("helpRemoveStretch", {
                  hours: hoursOf(day, stretch, language),
                })}
                haptic="light"
                hitSlop={{ left: space.sm, right: space.lg }}
                onPress={() => onRemove(index)}
                style={{
                  alignItems: "center",
                  // As tall as the ring leaves room for.
                  height: Math.min(40, READING_ROWS / day.stretches.length),
                  justifyContent: "center",
                  width: 36,
                }}
              >
                <SymbolView name="minus.circle.fill" size={20} tintColor={ink.secondary} />
              </PressableFeedback>
            ) : null}
          </View>
        );
      })}
      <Text
        {...unread}
        maxFontSizeMultiplier={1}
        style={[type.footnote, { color: ink.secondary, textAlign: "center" }]}
      >
        {opening && day.stretches[held.index]?.start === day.floor
          ? t("helpHackingStarts")
          : isAllDay(day, day.stretches[0])
            ? t("helpDayAll")
            : scheduleDurationLabel(
                {
                  startsAt: new Date(0).toISOString(),
                  endsAt: new Date(total).toISOString(),
                },
                t,
              )}
      </Text>
    </>
  );
}

/** The day's own landmarks; the hours between them stay back. */
const LANDMARKS = [0, 8, 12, 20, 24];

function Numbers({ day, face }: { day: DialDay; face: Face }) {
  const { language } = useLocale();
  const ink = useDialColors();
  const inside = face.radius - face.band / 2;
  const opens = day.floor > day.turn ? day.floor - day.turn : null;
  const marks = HOURS.filter((hour) => hour % 2 === 0)
    .map((hour) => ({
      label: String(hour),
      after: hour * HOUR,
      first: LANDMARKS.includes(hour),
    }))
    .filter(({ after }) => opens === null || Math.abs(after - opens) >= 1.5 * HOUR);
  if (opens !== null)
    marks.push({ label: clockOf(day.floor, language), after: opens, first: true });
  const ticks = HOURS.filter((hour) => hour > 0)
    .map((hour) => {
      const outer = pointAt(face, hour * HOUR, inside - 4);
      const inner = pointAt(face, hour * HOUR, inside - 9);
      return `M${outer.x} ${outer.y}L${inner.x} ${inner.y}`;
    })
    .join("");
  // Between two numbers, like the moon, so the middle stays free for the hours.
  const dawn = pointAt(face, DAWN - HOUR, inside - 20);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={{ height: face.size, left: 0, position: "absolute", top: 0, width: face.size }}
    >
      <Svg width={face.size} height={face.size}>
        <Path d={ticks} fill="none" stroke={ink.dots} strokeWidth={1} />
      </Svg>
      {marks.map(({ label, after, first }) => {
        const { x, y } = pointAt(face, after, inside - (label.length > 2 ? 30 : 20));
        return (
          <Text
            key={label}
            maxFontSizeMultiplier={1}
            style={[
              type.caption,
              {
                color: first ? ink.label : ink.dots,
                fontVariant: ["tabular-nums"],
                fontWeight: first ? "600" : "400",
                left: x - 24,
                position: "absolute",
                textAlign: "center",
                top: y - type.caption.lineHeight / 2,
                width: 48,
              },
            ]}
          >
            {label}
          </Text>
        );
      })}
      {(
        [
          { icon: "moon", x: face.size / 2, y: face.size / 2 - inside + 22 },
          { icon: "sun.max", ...dawn },
        ] as const
      ).map(({ icon, x, y }) => (
        <View key={icon} style={{ left: x - 8, position: "absolute", top: y - 8 }}>
          <SymbolView name={icon} size={16} tintColor={ink.label} />
        </View>
      ))}
    </View>
  );
}
