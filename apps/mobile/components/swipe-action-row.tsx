import { type ReactNode, useRef } from "react";
import { type ColorValue, View, type ViewStyle } from "react-native";
import type { NativeGesture } from "react-native-gesture-handler";
import Swipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import Animated, { type SharedValue, useAnimatedStyle } from "react-native-reanimated";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { swipeGestureProps } from "@/lib/swipe-gesture";
import { colors } from "@/theme";

export const SWIPE_ACTION_WIDTH = 88;

export interface SwipeAction {
  icon: SymbolViewProps["name"];
  label: string;
  name?: string;
  color: ColorValue;
  onPress: () => void;
  closeOnPress?: boolean;
}

let openRow: SwipeableMethods | null = null;

/** R043: nothing is drawn at rest, so a row without a fill never shows it through its text. */
function RevealAction({
  translation,
  side,
  action,
  close,
}: {
  translation: SharedValue<number>;
  side: "leading" | "trailing";
  action: SwipeAction;
  close: () => void;
}) {
  const revealed = useAnimatedStyle(() => ({
    width: Math.max(0, side === "trailing" ? -translation.value : translation.value),
  }));
  return (
    <View style={{ width: SWIPE_ACTION_WIDTH }}>
      <Animated.View
        style={[
          {
            backgroundColor: action.color,
            bottom: 0,
            overflow: "hidden",
            position: "absolute",
            top: 0,
          },
          side === "trailing" ? { right: 0 } : { left: 0 },
          revealed,
        ]}
      >
        <PressableFeedback
          accessibilityLabel={action.label}
          accessibilityRole="button"
          onPress={() => {
            action.onPress();
            if (action.closeOnPress) close();
          }}
          style={{ alignItems: "center", flex: 1, justifyContent: "center" }}
        >
          <SymbolView
            accessible={false}
            name={action.icon}
            size={22}
            tintColor={colors.accentText}
          />
        </PressableFeedback>
      </Animated.View>
    </View>
  );
}

export function swipeActions(actions: SwipeAction[]) {
  return actions.map((action) => ({ name: action.name ?? action.label, label: action.label }));
}

export function runSwipeAction(actions: SwipeAction[]) {
  return (event: { nativeEvent: { actionName: string } }) =>
    actions
      .find((action) => (action.name ?? action.label) === event.nativeEvent.actionName)
      ?.onPress();
}

/**
 * R042: row content paints its own opaque background. With `accessibilityLabel` the row is one
 * accessible element; without, its content names the actions through `swipeActions`.
 */
export function SwipeActionRow({
  enabled = true,
  leading,
  trailing,
  scrollGesture,
  onDragStart,
  onSettle,
  accessibilityLabel,
  contentStyle,
  children,
}: {
  enabled?: boolean;
  leading?: SwipeAction;
  trailing?: SwipeAction;
  /** The vertical list's gesture may run alongside the row's horizontal pan. */
  scrollGesture?: NativeGesture;
  onDragStart?: () => void;
  onSettle?: () => void;
  accessibilityLabel?: string;
  contentStyle?: ViewStyle;
  children: ReactNode;
}) {
  const swipeable = useRef<SwipeableMethods>(null);
  const close = () => swipeable.current?.close();
  const actions = [leading, trailing].flatMap((action) => (action ? [action] : []));
  return (
    <Swipeable
      ref={swipeable}
      enabled={enabled}
      containerStyle={{ width: "100%" }}
      friction={1}
      overshootLeft={false}
      overshootRight={false}
      leftThreshold={SWIPE_ACTION_WIDTH / 2}
      rightThreshold={SWIPE_ACTION_WIDTH / 2}
      {...swipeGestureProps(scrollGesture)}
      onSwipeableOpenStartDrag={() => {
        if (openRow !== swipeable.current) openRow?.close();
        openRow = swipeable.current;
        onDragStart?.();
      }}
      onSwipeableCloseStartDrag={onDragStart}
      onSwipeableWillOpen={onSettle}
      onSwipeableWillClose={onSettle}
      renderLeftActions={
        leading
          ? (_, translation) => (
              <RevealAction
                translation={translation}
                side="leading"
                action={leading}
                close={close}
              />
            )
          : undefined
      }
      renderRightActions={
        trailing
          ? (_, translation) => (
              <RevealAction
                translation={translation}
                side="trailing"
                action={trailing}
                close={close}
              />
            )
          : undefined
      }
    >
      <View
        // A row with its own accessible content keeps it: the actions then belong to that content.
        accessible={accessibilityLabel !== undefined}
        accessibilityLabel={accessibilityLabel}
        accessibilityActions={accessibilityLabel === undefined ? undefined : swipeActions(actions)}
        onAccessibilityAction={
          accessibilityLabel === undefined ? undefined : runSwipeAction(actions)
        }
        style={contentStyle}
      >
        {children}
      </View>
    </Swipeable>
  );
}
