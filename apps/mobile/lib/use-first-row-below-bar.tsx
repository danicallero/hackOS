import { HeaderHeightContext } from "expo-router/react-navigation";
import { useCallback, useContext, useRef, useState } from "react";
import {
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  View,
  type ViewProps,
} from "react-native";

type CellProps = ViewProps & { index: number };

/**
 * The first row of a `FlatList` the bar does not cover. The list's own viewability counts the rows
 * under a transparent bar as visible.
 */
export function useFirstRowBelowBar() {
  const barHeight = useContext(HeaderHeightContext) ?? 0;
  const bottoms = useRef<number[]>([]).current;
  const [firstRow, setFirstRow] = useState(0);

  const CellRendererComponent = useCallback(
    ({ index, onLayout, ...props }: CellProps) => (
      <View
        {...props}
        onLayout={(event: LayoutChangeEvent) => {
          const { y, height } = event.nativeEvent.layout;
          bottoms[index] = y + height;
          onLayout?.(event);
        }}
      />
    ),
    [bottoms],
  );
  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const barBottom = event.nativeEvent.contentOffset.y + barHeight;
      setFirstRow(
        Math.max(
          0,
          bottoms.findIndex((bottom) => bottom > barBottom),
        ),
      );
    },
    [barHeight, bottoms],
  );
  return { firstRow, listProps: { CellRendererComponent, onScroll, scrollEventThrottle: 16 } };
}
