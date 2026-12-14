import { type ReactNode, useRef } from "react";
import { type ColorValue, Pressable, View, type ViewStyle } from "react-native";
import type { NativeGesture } from "react-native-gesture-handler";
import Swipeable, {
  type SwipeableMethods,
  type SwipeableProps,
} from "react-native-gesture-handler/ReanimatedSwipeable";
import Animated, { type SharedValue, useAnimatedStyle } from "react-native-reanimated";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { colors } from "@/theme";

export const SWIPE_ACTION_WIDTH = 88;

export interface SwipeAction {
  icon: SymbolViewProps["name"];
  label: string;
  /** What assistive tech sends back; defaults to the label. */
  name?: string;
  color: ColorValue;
  onPress: () => void;
  /** Spring the row shut after the action instead of leaving it open. */
  closeOnPress?: boolean;
}

/** Only one row stays swiped open, as in UIKit's lists. */
let openRow: SwipeableMethods | null = null;

/**
 * The colour grows with the swipe, so it only ever fills what the row has uncovered: nothing is
 * drawn at rest, and a row without a fill never shows it through its text (R043).
 */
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
        <Pressable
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
        </Pressable>
      </Animated.View>
    </View>
  );
}

/** VoiceOver and TalkBack reach each action by name; the label is what they announce. */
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
 * A row that slides to uncover an action on either edge, shared by every swipe list (R042):
 * the picker's chosen people and companies, the inbox. Row content paints its own opaque
 * background. With an `accessibilityLabel` the row is one accessible element exposing both actions; without,
 * the row content names them through `swipeActions`.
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
  /** Uncovered by dragging the row to the right. */
  leading?: SwipeAction;
  /** Uncovered by dragging the row to the left. */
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
      simultaneousWith={scrollGesture as SwipeableProps["simultaneousWith"]}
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
