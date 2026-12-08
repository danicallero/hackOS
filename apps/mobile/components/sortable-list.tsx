import { createContext, type ReactNode, useContext, useEffect } from "react";
import { type AccessibilityActionEvent, View, type ViewStyle } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useInk } from "@/components/form-ink";
import { SymbolView } from "@/components/symbol";
import { haptic } from "@/lib/haptics";

type Slots = Record<string, number>;

/** The scrolling host of a sortable list stops scrolling while a row is dragged. */
export const SortableScrollLock = createContext<(dragging: boolean) => void>(() => {});

/** `order` with `key` moved `delta` places (clamped to the list). */
export function moveKey<K extends string>(order: readonly K[], key: K, delta: number): K[] {
  const from = order.indexOf(key);
  const to = Math.min(order.length - 1, Math.max(0, from + delta));
  const next = order.filter((item) => item !== key);
  next.splice(to, 0, key);
  return next;
}

function slotsOf(order: readonly string[]): Slots {
  return Object.fromEntries(order.map((key, index) => [key, index]));
}

export interface SortableHandleText {
  label: string;
  position: string;
  moveUp: string;
  moveDown: string;
}

/** Width of the drag handle, for callers' separator insets. */
export const SORTABLE_HANDLE_WIDTH = 44;

/**
 * Rows reordered by dragging their handle (or with the VoiceOver move actions). The handle leads
 * the row, away from the side a thumb scrolls with, unless the row places it itself. Every row has
 * the same `height`, so a drag maps to a slot by division.
 */
export function SortableList<K extends string>({
  keys,
  height,
  onReorder,
  renderRow,
  handleText,
  separatorInset,
  separateFirst = false,
  rowStyle,
  handleInContent = false,
}: {
  keys: readonly K[];
  height: number;
  onReorder: (order: K[]) => void;
  /** The row's content, laid out after the handle; with `handleInContent` it places `handle`. */
  renderRow: (key: K, handle: ReactNode) => ReactNode;
  /** For rows that slide as a whole, handle included. */
  handleInContent?: boolean;
  handleText: (key: K, index: number) => SortableHandleText;
  separatorInset: number;
  /** The list follows another row, so the first one has a separator too. */
  separateFirst?: boolean;
  rowStyle?: ViewStyle;
}) {
  const orderKey = keys.join(",");
  const slots = useSharedValue<Slots>(slotsOf(keys));
  const active = useSharedValue<string | null>(null);
  const lockScroll = useContext(SortableScrollLock);

  // A saved (or rolled back) order moves the rows to it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: orderKey is the order's identity.
  useEffect(() => {
    slots.value = slotsOf(keys);
  }, [orderKey, slots]);

  function drop(final: Slots) {
    lockScroll(false);
    const next = [...keys].sort((a, b) => (final[a] ?? 0) - (final[b] ?? 0));
    if (next.join(",") !== orderKey) onReorder(next);
  }

  return (
    <View style={{ height: height * keys.length }}>
      {keys.map((key, index) => (
        <SortableRow
          key={key}
          id={key}
          index={index}
          count={keys.length}
          height={height}
          slots={slots}
          active={active}
          text={handleText(key, index)}
          separatorInset={separatorInset}
          separateFirst={separateFirst}
          rowStyle={rowStyle}
          handleInContent={handleInContent}
          onMove={(delta) => onReorder(moveKey(keys, key, delta))}
          onDragStart={() => lockScroll(true)}
          onDrop={drop}
        >
          {(handle) => renderRow(key, handle)}
        </SortableRow>
      ))}
    </View>
  );
}

function SortableRow({
  id,
  index,
  count,
  height,
  slots,
  active,
  text,
  separatorInset,
  separateFirst,
  rowStyle,
  handleInContent,
  onMove,
  onDragStart,
  onDrop,
  children,
}: {
  id: string;
  /** Saved position; `slots` also tracks it live during a drag. */
  index: number;
  count: number;
  height: number;
  slots: SharedValue<Slots>;
  active: SharedValue<string | null>;
  text: SortableHandleText;
  separatorInset: number;
  separateFirst: boolean;
  rowStyle?: ViewStyle;
  handleInContent: boolean;
  onMove: (delta: number) => void;
  onDragStart: () => void;
  onDrop: (slots: Slots) => void;
  children: (handle: ReactNode) => ReactNode;
}) {
  const reducedMotion = useReducedMotion();
  const ink = useInk();
  const top = useSharedValue(index * height);
  const startTop = useSharedValue(0);
  const duration = reducedMotion ? 0 : 180;

  // Neighbors slide into the slot the dragged row leaves.
  useAnimatedReaction(
    () => slots.value[id] ?? index,
    (next) => {
      if (active.value !== id) top.value = withTiming(next * height, { duration });
    },
    [height, duration, index],
  );

  const pan = Gesture.Pan()
    .minDistance(0)
    .onBegin(() => {
      active.value = id;
      startTop.value = top.value;
      runOnJS(onDragStart)();
      runOnJS(haptic)("light");
    })
    .onUpdate((event) => {
      const y = Math.min((count - 1) * height, Math.max(0, startTop.value + event.translationY));
      top.value = y;
      const from = slots.value[id] ?? 0;
      const to = Math.round(y / height);
      if (to === from) return;
      const next: Slots = {};
      for (const [other, position] of Object.entries(slots.value)) {
        if (other === id) next[other] = to;
        else if (from < to && position > from && position <= to) next[other] = position - 1;
        else if (to < from && position >= to && position < from) next[other] = position + 1;
        else next[other] = position;
      }
      slots.value = next;
      runOnJS(haptic)("selection");
    })
    .onFinalize(() => {
      top.value = withTiming((slots.value[id] ?? 0) * height, { duration });
      active.value = null;
      runOnJS(onDrop)(slots.value);
    });

  const liftStyle = useAnimatedStyle(() => {
    const lifted = active.value === id;
    return {
      transform: [{ translateY: top.value }],
      zIndex: lifted ? 1 : 0,
    };
  });
  // The shadow is a layer whose opacity animates: an animated `boxShadow` never settled back.
  const shadowStyle = useAnimatedStyle(() => ({
    opacity: withTiming(active.value === id ? 1 : 0, { duration }),
  }));
  const separatorStyle = useAnimatedStyle(() => ({
    opacity: (separateFirst || (slots.value[id] ?? 0) > 0) && active.value === null ? 1 : 0,
  }));

  function onAccessibilityAction(event: AccessibilityActionEvent) {
    if (event.nativeEvent.actionName === "moveUp") onMove(-1);
    if (event.nativeEvent.actionName === "moveDown") onMove(1);
  }

  const handle = (
    <GestureDetector gesture={pan}>
      <View
        accessible
        accessibilityLabel={text.label}
        accessibilityValue={{ text: text.position }}
        accessibilityActions={[
          ...(index > 0 ? [{ name: "moveUp", label: text.moveUp }] : []),
          ...(index < count - 1 ? [{ name: "moveDown", label: text.moveDown }] : []),
        ]}
        onAccessibilityAction={onAccessibilityAction}
        style={{
          alignItems: "center",
          alignSelf: "stretch",
          justifyContent: "center",
          width: SORTABLE_HANDLE_WIDTH,
        }}
      >
        <SymbolView
          name="line.3.horizontal"
          tintColor={ink.tertiaryLabel}
          size={18}
          accessible={false}
        />
      </View>
    </GestureDetector>
  );

  return (
    <Animated.View
      style={[
        {
          backgroundColor: ink.row,
          height,
          left: 0,
          position: "absolute",
          right: 0,
          top: 0,
        },
        liftStyle,
      ]}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          {
            backgroundColor: ink.card,
            bottom: 0,
            boxShadow: "0px 4px 12px rgba(0, 0, 0, 0.18)",
            left: 0,
            position: "absolute",
            right: 0,
            top: 0,
          },
          shadowStyle,
        ]}
      />
      <Animated.View
        style={[
          { backgroundColor: ink.separator, height: 0.5, marginLeft: separatorInset },
          separatorStyle,
        ]}
      />
      <View style={[{ alignItems: "center", flex: 1, flexDirection: "row" }, rowStyle]}>
        {handleInContent ? (
          children(handle)
        ) : (
          <>
            {handle}
            {children(null)}
          </>
        )}
      </View>
    </Animated.View>
  );
}
