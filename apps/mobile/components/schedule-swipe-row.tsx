import { type ReactNode, useRef } from "react";
import { type ColorValue, Text, useWindowDimensions, View, type ViewStyle } from "react-native";
import type { NativeGesture } from "react-native-gesture-handler";
import Swipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import Animated, {
  type AnimatedStyle,
  runOnJS,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SwipeRowContent } from "@/components/swipe-action-row";
import { SymbolView } from "@/components/symbol";
import { haptic } from "@/lib/haptics";
import { swipeGestureProps } from "@/lib/swipe-gesture";
import {
  CHROME_MAX_FONT_SIZE_MULTIPLIER,
  colors,
  MIN_TARGET,
  motion,
  radius,
  space,
  type,
} from "@/theme";

const CIRCLE = MIN_TARGET;
const SLOT = CIRCLE + space.md;
/** A shorter row would clip the circle and caption. */
export const SWIPE_ROW_MIN_HEIGHT = CIRCLE + space.xl;
// Drag past the open actions that arms the primary one, as in Mail.
const FULL_SWIPE = 72;

// One row open at a time, as in Mail: dragging another springs the previous one back.
let openRow: SwipeableMethods | null = null;

/**
 * Admin-only swipe actions on a schedule row (H59 3c), behaving like Mail: the whole row slides,
 * each action grows in as space opens, and dragging further stretches the primary one (edit)
 * until releasing runs it.
 */
export function ScheduleSwipeRow({
  enabled,
  editLabel,
  deleteLabel,
  editCaption,
  deleteCaption,
  onEdit,
  onDelete,
  scrollGesture,
  interactive = false,
  children,
}: {
  enabled: boolean;
  editLabel?: string;
  deleteLabel: string;
  editCaption?: string;
  deleteCaption?: string;
  onEdit?: () => void;
  onDelete: () => void;
  /** The vertical SectionList gesture may run alongside the row's horizontal pan. */
  scrollGesture?: NativeGesture;
  /** As in `SwipeActionRow`: the content takes the focus and the actions. */
  interactive?: boolean;
  children: ReactNode;
}) {
  const swipeable = useRef<SwipeableMethods>(null);
  const armed = useRef(false);
  if (!enabled) return <>{children}</>;
  const setArmed = (next: boolean) => {
    if (next) void haptic("selection");
    armed.current = next;
  };
  const actions = [
    ...(onEdit && editLabel
      ? [{ icon: "pencil" as const, label: editLabel, color: colors.accent, onPress: onEdit }]
      : []),
    {
      icon: "trash.fill" as const,
      label: deleteLabel,
      color: colors.destructive,
      onPress: onDelete,
    },
  ];
  return (
    <Swipeable
      ref={swipeable}
      enabled
      containerStyle={{ width: "100%" }}
      rightThreshold={40}
      overshootFriction={1}
      animationOptions={motion.springSoft}
      onSwipeableOpenStartDrag={() => {
        if (openRow !== swipeable.current) openRow?.close();
        openRow = swipeable.current;
      }}
      {...swipeGestureProps(scrollGesture)}
      onSwipeableWillOpen={() => {
        if (!armed.current) return;
        armed.current = false;
        swipeable.current?.close();
        onEdit?.();
      }}
      renderRightActions={(_progress, translation) => (
        <RevealActions
          translation={translation}
          onArm={setArmed}
          editLabel={editLabel}
          deleteLabel={deleteLabel}
          editCaption={editCaption}
          deleteCaption={deleteCaption}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      )}
    >
      <SwipeRowContent accessible={!interactive} actions={actions}>
        {children}
      </SwipeRowContent>
    </Swipeable>
  );
}

function RevealActions({
  translation,
  onArm,
  editLabel,
  deleteLabel,
  editCaption,
  deleteCaption,
  onEdit,
  onDelete,
}: {
  translation: SharedValue<number>;
  onArm: (armed: boolean) => void;
  editLabel?: string;
  deleteLabel: string;
  editCaption?: string;
  deleteCaption?: string;
  onEdit?: () => void;
  onDelete: () => void;
}) {
  const hasEdit = Boolean(onEdit && editLabel);
  const { fontScale } = useWindowDimensions();
  const slot = SLOT * Math.min(CHROME_MAX_FONT_SIZE_MULTIPLIER, Math.max(1, fontScale));
  const width = (hasEdit ? 2 : 1) * slot + space.sm;
  const full = useSharedValue(0);
  useAnimatedReaction(
    () => -translation.value > width + FULL_SWIPE,
    (next, previous) => {
      if (previous === null || next === previous) return;
      full.value = withSpring(next ? 1 : 0, motion.spring);
      runOnJS(onArm)(next && hasEdit);
    },
  );
  const stretchStyle = useAnimatedStyle(() => {
    const stretched = CIRCLE + Math.max(0, -translation.value - width);
    const covering = Math.max(stretched, -translation.value - space.lg);
    return { width: stretched + (covering - stretched) * full.value };
  });

  return (
    <View style={{ width }}>
      <RevealAction
        translation={translation}
        full={hasEdit ? full : undefined}
        rest={width}
        slot={slot}
        position={hasEdit ? 1 : 0}
        icon="trash.fill"
        label={deleteLabel}
        caption={deleteCaption}
        color={colors.destructive}
        onPress={onDelete}
      />
      {onEdit && editLabel ? (
        <RevealAction
          translation={translation}
          rest={width}
          slot={slot}
          position={0}
          stretch={stretchStyle}
          icon="pencil"
          label={editLabel}
          caption={editCaption}
          color={colors.accent}
          onPress={onEdit}
        />
      ) : null}
    </View>
  );
}

function RevealAction({
  translation,
  full,
  rest,
  slot,
  position,
  stretch,
  icon,
  label,
  caption,
  color,
  onPress,
}: {
  translation: SharedValue<number>;
  /** Set on a secondary action: it makes way for the stretching primary, then fades under it. */
  full?: SharedValue<number>;
  rest: number;
  /** The column of one action, as wide as its caption needs. */
  slot: number;
  position: number;
  stretch?: AnimatedStyle<ViewStyle>;
  icon: "pencil" | "trash.fill";
  label: string;
  caption?: string;
  color: ColorValue;
  onPress: () => void;
}) {
  const appear = useAnimatedStyle(() => {
    const shown = Math.min(
      1,
      Math.max(0, (-translation.value - position * slot - space.lg) / CIRCLE),
    );
    return {
      opacity: shown * (1 - (full?.value ?? 0)),
      transform: [
        { translateX: full ? -Math.max(0, -translation.value - rest) : 0 },
        { scale: 0.4 + 0.6 * shown },
      ],
    };
  });
  return (
    <Animated.View
      style={[
        {
          alignItems: "center",
          bottom: space.sm,
          justifyContent: "center",
          position: "absolute",
          right: space.lg + position * slot,
          top: 0,
        },
        appear,
      ]}
    >
      <Animated.View style={[{ height: CIRCLE, width: CIRCLE }, stretch]}>
        <PressableFeedback
          feedback="scale"
          accessibilityLabel={label}
          accessibilityRole="button"
          onPress={onPress}
          style={{
            alignItems: "center",
            backgroundColor: color,
            borderRadius: radius.full,
            flex: 1,
            justifyContent: "center",
          }}
        >
          <SymbolView name={icon} tintColor={colors.accentText} size={19} accessible={false} />
        </PressableFeedback>
      </Animated.View>
      {caption ? (
        <Text
          accessible={false}
          maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
          numberOfLines={1}
          style={[
            type.caption,
            {
              color: colors.secondaryLabel,
              marginTop: space.xxs,
              textAlign: "center",
              marginHorizontal: (CIRCLE - slot) / 2,
              width: slot,
            },
          ]}
        >
          {caption}
        </Text>
      ) : null}
    </Animated.View>
  );
}
