import { type ReactNode, useRef } from "react";
import { type ColorValue, Platform, Text, View, type ViewStyle } from "react-native";
import type { NativeGesture } from "react-native-gesture-handler";
import Swipeable, {
  type SwipeableMethods,
  type SwipeableProps,
} from "react-native-gesture-handler/ReanimatedSwipeable";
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
import { SymbolView } from "@/components/symbol";
import { haptic } from "@/lib/haptics";
import {
  CHROME_MAX_FONT_SIZE_MULTIPLIER,
  colors,
  MIN_TARGET,
  motion,
  radius,
  space,
  type,
} from "@/theme";

// RNGH's default horizontal activation threshold (10px, see
// `dragOffsetFromRight`) is easy to false-trigger from the slight horizontal
// drift of an otherwise-vertical scroll gesture on Android, which opens or
// snaps shut the row mid-scroll and takes the edit/delete buttons along with
// it. iOS doesn't exhibit this — its native scroll view already disambiguates
// mostly-vertical touches before RNGH sees them — so only widen the
// threshold on Android. `Swipeable` has no vertical counterpart to this prop
// (no `failOffsetY`), so a hard/fast scroll can still occasionally cross this
// distance before RNGH's own touch-slop resolves the gesture as vertical;
// this only reduces how often that happens, it can't rule it out (#626).
const ANDROID_DRAG_OFFSET_FROM_RIGHT = -48;

const CIRCLE = MIN_TARGET;
const SLOT = CIRCLE + space.md;
/** A circle and its caption; a shorter row would clip them. */
export const SWIPE_ROW_MIN_HEIGHT = CIRCLE + space.xl;
// Drag past the open actions that arms the primary one, as in Mail.
const FULL_SWIPE = 72;

// One row open at a time, as in Mail: dragging another springs the previous one back.
let openRow: SwipeableMethods | null = null;

/**
 * Admin-only swipe actions on a Horario row (H59 3c), behaving like Mail: the whole row slides,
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
  children: ReactNode;
}) {
  const swipeable = useRef<SwipeableMethods>(null);
  const armed = useRef(false);
  if (!enabled) return <>{children}</>;
  const setArmed = (next: boolean) => {
    if (next) void haptic("selection");
    armed.current = next;
  };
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
      dragOffsetFromRight={Platform.OS === "android" ? ANDROID_DRAG_OFFSET_FROM_RIGHT : undefined}
      simultaneousWith={scrollGesture as SwipeableProps["simultaneousWith"]}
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
      {children}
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
  const width = (hasEdit ? 2 : 1) * SLOT + space.sm;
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
  /** Width of the opened actions. */
  rest: number;
  /** Slot counted from the trailing edge. */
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
      Math.max(0, (-translation.value - position * SLOT - space.lg) / CIRCLE),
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
          right: space.lg + position * SLOT,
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
              width: CIRCLE,
            },
          ]}
        >
          {caption}
        </Text>
      ) : null}
    </Animated.View>
  );
}
