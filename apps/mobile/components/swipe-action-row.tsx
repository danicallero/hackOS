import { createContext, type ReactNode, useContext, useRef } from "react";
import { type ColorValue, Text, View, type ViewStyle } from "react-native";
import type { NativeGesture } from "react-native-gesture-handler";
import Swipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import Animated, { type SharedValue, useAnimatedStyle } from "react-native-reanimated";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { haptic } from "@/lib/haptics";
import { swipeGestureProps } from "@/lib/swipe-gesture";
import { colors, space, type } from "@/theme";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER } from "@/theme/dynamic-type";

export const SWIPE_ACTION_WIDTH = 88;

export interface SwipeAction {
  icon: SymbolViewProps["name"];
  label: string;
  name?: string;
  /** Written under the symbol. `label` may say more, such as whose row it is. */
  caption?: string;
  color: ColorValue;
  onPress: () => void;
  closeOnPress?: boolean;
}

let openRow: SwipeableMethods | null = null;

/** R043: nothing is drawn at rest, so a row without a fill never shows it through its text. */
function RevealAction({
  translation,
  side,
  before = 0,
  widest = Number.POSITIVE_INFINITY,
  action,
  close,
}: {
  translation: SharedValue<number>;
  side: "leading" | "trailing";
  /** Width of the actions the drag uncovers first. */
  before?: number;
  /** An action with another one after it stops at its own column, or it would cover that one. */
  widest?: number;
  action: SwipeAction;
  close: () => void;
}) {
  const revealed = useAnimatedStyle(() => ({
    width: Math.min(
      widest,
      Math.max(0, (side === "trailing" ? -translation.value : translation.value) - before),
    ),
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
            void haptic("light");
            action.onPress();
            if (action.closeOnPress) close();
          }}
          style={{ alignItems: "center", flex: 1, gap: space.xxs, justifyContent: "center" }}
        >
          <SymbolView
            accessible={false}
            name={action.icon}
            size={22}
            tintColor={colors.accentText}
          />
          {action.caption ? (
            <Text
              maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
              numberOfLines={1}
              style={{
                ...type.caption,
                color: colors.accentText,
                fontWeight: "600",
                paddingHorizontal: space.xs,
                textAlign: "center",
                // The column grows with the drag; its caption keeps the final width and never rewraps.
                width: SWIPE_ACTION_WIDTH,
              }}
            >
              {action.caption}
            </Text>
          ) : null}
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

type AccessibilityActions = {
  accessibilityActions: ReturnType<typeof swipeActions>;
  onAccessibilityAction: ReturnType<typeof runSwipeAction>;
};
const RowActionsContext = createContext<AccessibilityActions | undefined>(undefined);

/** Spread on the control inside a swipe row, so a screen reader finds there what the swipe does. */
export const useSwipeRowActions = () => useContext(RowActionsContext);

/** Gives what a swipe does to the row itself, or to the control inside it that takes the focus. */
export function SwipeRowContent({
  actions,
  accessible,
  accessibilityLabel,
  style,
  children,
}: {
  actions: SwipeAction[];
  accessible: boolean;
  accessibilityLabel?: string;
  style?: ViewStyle;
  children: ReactNode;
}) {
  const own = {
    accessibilityActions: swipeActions(actions),
    onAccessibilityAction: runSwipeAction(actions),
  };
  return (
    <RowActionsContext.Provider value={own}>
      <View
        accessible={accessible}
        accessibilityLabel={accessibilityLabel}
        {...(accessible ? own : null)}
        style={style}
      >
        {children}
      </View>
    </RowActionsContext.Provider>
  );
}

/**
 * The row is one accessible element read as `accessibilityLabel`: without it, iOS also reads the
 * names of its symbols. With `interactive` its content takes the focus and the actions, through
 * `useSwipeRowActions` or `swipeActions`.
 */
type RowReading =
  | { interactive: true; accessibilityLabel?: undefined }
  | { interactive?: false; accessibilityLabel: string };

/** R042: row content paints its own opaque background. */
export function SwipeActionRow({
  enabled = true,
  leading,
  trailing,
  scrollGesture,
  onDragStart,
  onSettle,
  accessibilityLabel,
  interactive = false,
  contentStyle,
  children,
}: {
  enabled?: boolean;
  leading?: SwipeAction;
  /** The first one sits next to the content. */
  trailing?: SwipeAction | SwipeAction[];
  /** The vertical list's gesture may run alongside the row's horizontal pan. */
  scrollGesture?: NativeGesture;
  onDragStart?: () => void;
  onSettle?: () => void;
  contentStyle?: ViewStyle;
  children: ReactNode;
} & RowReading) {
  const swipeable = useRef<SwipeableMethods>(null);
  const close = () => swipeable.current?.close();
  const trailed = trailing ? [trailing].flat() : [];
  const actions = leading ? [leading, ...trailed] : trailed;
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
        trailed.length > 0
          ? (_, translation) => (
              <View style={{ flexDirection: "row" }}>
                {trailed.map((action, index) => (
                  <RevealAction
                    key={action.name ?? action.label}
                    translation={translation}
                    side="trailing"
                    before={(trailed.length - 1 - index) * SWIPE_ACTION_WIDTH}
                    widest={index > 0 ? SWIPE_ACTION_WIDTH : undefined}
                    action={action}
                    close={close}
                  />
                ))}
              </View>
            )
          : undefined
      }
    >
      <SwipeRowContent
        accessible={!interactive}
        accessibilityLabel={accessibilityLabel}
        actions={actions}
        style={contentStyle}
      >
        {children}
      </SwipeRowContent>
    </Swipeable>
  );
}
