import { memo, type ReactNode, useEffect } from "react";
import { type ColorValue, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { PressableFeedback } from "@/components/pressable-feedback";
import { TONE_SURFACE } from "@/components/project-ui";
import { SkeletonBar, SkeletonGroup } from "@/components/skeleton";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { formatEtaMinutes, type StateTone } from "@/lib/projects";
import {
  QUEUE_CARD_STEPS,
  QUEUE_STEP_NAME,
  type QueueEntry,
  type QueueStep,
  URGENT_STEPS,
} from "@/lib/queue-ladder";
import { colors, radius, space, type } from "@/theme";

const LOOK: Record<
  QueueStep,
  { symbol: SymbolViewProps["name"]; tone: StateTone; ink: ColorValue }
> = {
  waiting: { symbol: "hourglass", tone: "neutral", ink: colors.secondaryLabel },
  getReady: { symbol: "bell.fill", tone: "accent", ink: colors.accent },
  goToDoor: { symbol: "door.left.hand.closed", tone: "warning", ink: colors.warning },
  enterNow: { symbol: "door.left.hand.open", tone: "success", ink: colors.success },
  presenting: { symbol: "play.circle", tone: "accent", ink: colors.accent },
  done: { symbol: "checkmark.circle", tone: "neutral", ink: colors.secondaryLabel },
};

/** Wide enough for a three digit position at the figure size and for its caption in every language. */
export const QUEUE_LEAD_WIDTH = 72;

/** The size is a pure function of the digit count, never of a measurement: shrink-to-fit froze at a tiny size in animated rows (R55). */
function positionType(position: number) {
  const digits = String(position).length;
  if (digits <= 3) return type.largeTitle;
  return digits === 4 ? type.title : type.title2;
}

/** Only the symbol breathes, so the card itself stays still; Reduce Motion freezes it. */
function Breathing({ active, children }: { active: boolean; children: ReactNode }) {
  const reduced = useReducedMotion();
  const level = useSharedValue(1);
  useEffect(() => {
    if (!active || reduced) {
      level.value = 1;
      return;
    }
    level.value = withRepeat(
      withTiming(0.35, { duration: 900, easing: Easing.inOut(Easing.ease) }),
      -1,
      true,
    );
    return () => cancelAnimation(level);
  }, [active, level, reduced]);
  const style = useAnimatedStyle(() => ({ opacity: level.value }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** The state, always in this one shape: tinted capsule, hue on the symbol, label ink on the text. */
function StateCapsule({ step }: { step: QueueStep }) {
  const { t } = useLocale();
  const look = LOOK[step];
  return (
    <View
      accessible={false}
      style={{
        alignItems: "center",
        alignSelf: "flex-start",
        backgroundColor: TONE_SURFACE[look.tone].background,
        borderCurve: "continuous",
        borderRadius: radius.full,
        flexDirection: "row",
        gap: space.xs,
        paddingHorizontal: space.md,
        paddingVertical: space.xxs,
      }}
    >
      <Breathing active={URGENT_STEPS.includes(step)}>
        <SymbolView accessible={false} name={look.symbol} size={13} tintColor={look.ink} />
      </Breathing>
      <Text numberOfLines={1} style={[type.footnote, { color: colors.label, fontWeight: "600" }]}>
        {t(QUEUE_STEP_NAME[step])}
      </Text>
    </View>
  );
}

type Translate = (key: MessageKey, vars?: Record<string, string>) => string;

/** What to do at the room, in one short line; Presenting has nothing to ask. */
function cardAction(step: QueueStep, t: Translate) {
  switch (step) {
    case "goToDoor":
      return { symbol: "hand.raised" as const, text: t("queueActionGoToDoor") };
    case "enterNow":
      return { symbol: "arrow.right.to.line" as const, text: t("queueActionEnter") };
    default:
      return null;
  }
}

/** The tutorial's pointer: a number in the row beside the fact a note below explains. */
export function QueueMark({ n }: { n: number }) {
  return (
    <View
      accessible={false}
      style={{
        alignItems: "center",
        backgroundColor: colors.primaryAction,
        borderRadius: radius.full,
        height: 20,
        justifyContent: "center",
        width: 20,
      }}
    >
      <Text
        maxFontSizeMultiplier={1}
        style={[type.caption, { color: colors.primaryActionText, fontWeight: "700" }]}
      >
        {n}
      </Text>
    </View>
  );
}

export type QueueMarks = Partial<Record<"position" | "eta" | "rooms", number>>;

/**
 * One queue of one project. Every state has one anatomy: a step at the room is a card whose first
 * line is what to do, the others are hairline rows led by the position. The tutorial draws this
 * same component per step (H38).
 */
export const QueueRow = memo(function QueueRow({
  item,
  step,
  marks,
  hideHint = false,
  onPress,
}: {
  item: QueueEntry;
  step: QueueStep;
  /** Set by the tutorial only, to number the facts its notes explain. */
  marks?: QueueMarks;
  hideHint?: boolean;
  onPress?: () => void;
}) {
  const { t } = useLocale();
  const queued = step === "waiting" || step === "getReady";
  const ranked = queued && item.position != null;
  const eta = queued ? formatEtaMinutes(item.etaMinutes, t) : null;
  const etaLine = eta && (item.etaMinutes ?? 0) > 0 ? t("queueEtaLine", { eta }) : eta;
  const rooms = item.rooms.map((room) => room.name).join(", ");
  const roomsLine =
    queued && rooms
      ? t(item.rooms.length === 1 ? "queuePresentInOne" : "queuePresentInMany", { rooms })
      : null;
  const card = QUEUE_CARD_STEPS.includes(step);
  const action = card ? cardAction(step, t) : null;
  const hint = step === "getReady" && !hideHint ? t("queueStepGetReadyHint") : null;
  const label = [
    t(QUEUE_STEP_NAME[step]),
    item.repoName,
    item.challengeTitle,
    ranked ? t("queuePositionA11y", { n: String(item.position) }) : null,
    etaLine,
    card ? item.room?.name : null,
    card ? item.room?.location : null,
    action?.text,
    hint,
    roomsLine,
  ]
    .filter(Boolean)
    .join(", ");

  if (card) {
    return (
      <PressableFeedback
        accessibilityLabel={label}
        accessibilityRole={onPress ? "button" : undefined}
        focusRadius={radius.container}
        onPress={onPress}
        style={{
          backgroundColor: colors.surface,
          borderCurve: "continuous",
          borderRadius: radius.container,
          gap: space.md,
          padding: space.lg,
        }}
      >
        <View style={{ alignItems: "flex-start", flexDirection: "row", gap: space.md }}>
          <View style={{ flex: 1, flexShrink: 1, gap: space.hair }}>
            {item.room ? (
              <>
                <Text numberOfLines={2} style={[type.title, { color: colors.label }]}>
                  {item.room.name}
                </Text>
                {item.room.location ? (
                  <Text numberOfLines={2} style={[type.subhead, { color: colors.secondaryLabel }]}>
                    {item.room.location}
                  </Text>
                ) : null}
              </>
            ) : null}
          </View>
          <View style={{ flexShrink: 0 }}>
            <StateCapsule step={step} />
          </View>
        </View>
        {action ? (
          <View style={{ alignItems: "flex-start", flexDirection: "row", gap: space.xs }}>
            <SymbolView
              accessible={false}
              name={action.symbol}
              size={15}
              tintColor={colors.label}
              style={{ marginTop: space.hair }}
            />
            <Text style={[type.subhead, { color: colors.label, flexShrink: 1 }]}>
              {action.text}
            </Text>
          </View>
        ) : null}
        <View style={{ gap: space.hair }}>
          <Text numberOfLines={2} style={[type.headline, { color: colors.label }]}>
            {item.challengeTitle}
          </Text>
          <Text numberOfLines={2} style={[type.caption, { color: colors.secondaryLabel }]}>
            {item.repoName}
          </Text>
        </View>
      </PressableFeedback>
    );
  }

  const done = step === "done";
  return (
    <PressableFeedback
      accessibilityLabel={label}
      accessibilityRole={onPress ? "button" : undefined}
      feedback="row"
      onPress={onPress}
      style={{
        alignItems: "center",
        flexDirection: "row",
        gap: space.md,
        minHeight: 72,
        paddingVertical: space.md,
      }}
    >
      <View testID="queue-lead" style={{ alignItems: "center", width: QUEUE_LEAD_WIDTH }}>
        {ranked ? (
          <>
            <Text
              maxFontSizeMultiplier={1}
              numberOfLines={1}
              testID="queue-position"
              style={[
                positionType(item.position ?? 0),
                { color: colors.label, fontVariant: ["tabular-nums"], textAlign: "center" },
              ]}
            >
              {item.position}
            </Text>
            <Text
              maxFontSizeMultiplier={1.3}
              numberOfLines={1}
              style={[type.caption, { color: colors.secondaryLabel }]}
            >
              {t("queuePositionLabel")}
            </Text>
            {marks?.position ? <QueueMark n={marks.position} /> : null}
          </>
        ) : (
          <SymbolView
            accessible={false}
            name={LOOK[step].symbol}
            size={28}
            tintColor={LOOK[step].ink}
          />
        )}
      </View>
      <View style={{ flex: 1, flexShrink: 1, gap: space.xs }}>
        <View style={{ alignItems: "flex-start", flexDirection: "row", gap: space.md }}>
          <View style={{ flex: 1, flexShrink: 1, gap: space.hair }}>
            <Text
              numberOfLines={2}
              style={[type.headline, { color: done ? colors.secondaryLabel : colors.label }]}
            >
              {item.repoName}
            </Text>
            <Text numberOfLines={2} style={[type.subhead, { color: colors.secondaryLabel }]}>
              {item.challengeTitle}
            </Text>
          </View>
          {done ? null : (
            <View style={{ flexShrink: 0 }}>
              <StateCapsule step={step} />
            </View>
          )}
        </View>
        {etaLine ? (
          <View style={{ alignItems: "center", flexDirection: "row", gap: space.xxs }}>
            <SymbolView
              accessible={false}
              name="clock"
              size={12}
              tintColor={colors.secondaryLabel}
            />
            <Text style={[type.footnote, { color: colors.secondaryLabel }]}>{etaLine}</Text>
            {marks?.eta ? <QueueMark n={marks.eta} /> : null}
          </View>
        ) : null}
        {hint ? <Text style={[type.subhead, { color: colors.label }]}>{hint}</Text> : null}
        {roomsLine ? (
          <View style={{ alignItems: "center", flexDirection: "row", gap: space.xs }}>
            <Text
              numberOfLines={2}
              style={[type.footnote, { color: colors.secondaryLabel, flexShrink: 1 }]}
            >
              {roomsLine}
            </Text>
            {marks?.rooms ? <QueueMark n={marks.rooms} /> : null}
          </View>
        ) : null}
      </View>
    </PressableFeedback>
  );
});

/** Placeholder rows with the real row's geometry, so loading never shifts the list. */
export function QueueRowsSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <SkeletonGroup testID="queue-skeleton">
      <View>
        {Array.from({ length: rows }, (_, index) => (
          <View
            // biome-ignore lint/suspicious/noArrayIndexKey: static placeholders
            key={index}
            style={{
              alignItems: "center",
              flexDirection: "row",
              gap: space.md,
              minHeight: 72,
              paddingVertical: space.md,
            }}
          >
            <View style={{ alignItems: "center", gap: space.xxs, width: QUEUE_LEAD_WIDTH }}>
              <SkeletonBar width={36} height={type.largeTitle.fontSize} />
              <SkeletonBar width={48} height={type.caption.fontSize} />
            </View>
            <View style={{ flex: 1, gap: space.xs }}>
              <SkeletonBar width="60%" height={type.headline.fontSize} />
              <SkeletonBar width="40%" />
              <SkeletonBar width="50%" />
            </View>
          </View>
        ))}
      </View>
    </SkeletonGroup>
  );
}
