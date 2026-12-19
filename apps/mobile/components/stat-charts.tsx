import { useState } from "react";
import { View } from "react-native";
import Svg, { Rect } from "react-native-svg";
import { useInk } from "@/components/form-ink";
import { space } from "@/theme";

const COLUMNS_HEIGHT = 96;
const BAR_HEIGHT = 8;

/**
 * Columns over time, one per bucket (H27 arrivals by hour). The busiest column is drawn in the
 * full label ink and the rest one step back, so the peak reads without an axis. The chart is one
 * image to assistive technology; `accessibilityLabel` carries its exact values.
 */
export function ColumnChart({
  values,
  accessibilityLabel,
}: {
  values: number[];
  accessibilityLabel: string;
}) {
  const ink = useInk();
  const [width, setWidth] = useState(0);
  const max = Math.max(1, ...values);
  const peak = values.indexOf(Math.max(...values));
  const slot = values.length > 0 ? width / values.length : 0;
  const gap = slot > 6 ? 2 : slot > 3 ? 1 : 0;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{ height: COLUMNS_HEIGHT }}
    >
      {width > 0 ? (
        <Svg width={width} height={COLUMNS_HEIGHT}>
          {values.map((n, index) => {
            const height = n > 0 ? Math.max(2, (n / max) * COLUMNS_HEIGHT) : 0;
            return (
              <Rect
                // biome-ignore lint/suspicious/noArrayIndexKey: one column per hour, in order.
                key={index}
                x={index * slot + gap / 2}
                y={COLUMNS_HEIGHT - height}
                width={Math.max(1, slot - gap)}
                height={height}
                rx={Math.min(2, (slot - gap) / 2)}
                fill={String(index === peak ? ink.label : ink.tertiaryLabel)}
              />
            );
          })}
          <Rect
            x={0}
            y={COLUMNS_HEIGHT - 1}
            width={width}
            height={1}
            fill={String(ink.separator)}
          />
        </Svg>
      ) : null}
    </View>
  );
}

/**
 * A part of a whole as one horizontal bar: the track is the whole, `parts` are nested shares
 * drawn from the start, largest first (accredited, then inside, out of expected); the last part
 * is the solid one. Decorative: the row beside it states the numbers.
 */
export function ShareBar({ whole, parts }: { whole: number; parts: number[] }) {
  const ink = useInk();
  const [width, setWidth] = useState(0);
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{ height: BAR_HEIGHT, marginTop: space.xxs }}
    >
      {width > 0 ? (
        <Svg width={width} height={BAR_HEIGHT}>
          <Rect
            width={width}
            height={BAR_HEIGHT}
            rx={BAR_HEIGHT / 2}
            fill={String(ink.separator)}
          />
          {parts.map((part, index) => {
            const share = whole > 0 ? Math.min(1, part / whole) : 0;
            return share > 0 ? (
              <Rect
                // biome-ignore lint/suspicious/noArrayIndexKey: parts are positional.
                key={index}
                width={Math.max(BAR_HEIGHT, share * width)}
                height={BAR_HEIGHT}
                rx={BAR_HEIGHT / 2}
                fill={String(index === parts.length - 1 ? ink.label : ink.tertiaryLabel)}
              />
            ) : null;
          })}
        </Svg>
      ) : null}
    </View>
  );
}
