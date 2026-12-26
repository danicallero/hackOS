import { Children, type ReactNode } from "react";
import { Text, useWindowDimensions, View } from "react-native";
import { washSurface } from "@/components/activity-hero";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { useInk } from "@/components/form-ink";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { colors, isAccessibilityTextSize, pressed, radius, space, type } from "@/theme";
import { rowShare } from "@/theme/row-share";

const TILE_HEIGHT = 68;

export interface ActionTileProps {
  icon: SymbolViewProps["name"];
  /** Drawn instead of `icon`, for a mark that is not a symbol. */
  leading?: ReactNode;
  label: string;
  accessibilityLabel?: string;
  /** The page's main action, solid like a filled button. One per row of tiles. */
  primary?: boolean;
  destructive?: boolean;
  selected?: boolean;
  disabled?: boolean;
  busy?: boolean;
  /** Faded but still a control: what it opens is hidden from everyone else (#934). */
  dimmed?: boolean;
  /** A small control over the tile's corner, outside its fading. */
  accessory?: ReactNode;
  onPress: () => void;
}

/** One of a few equal actions under a page's title: the icon over its label. */
export function ActionTile({
  icon,
  leading,
  label,
  accessibilityLabel = label,
  primary = false,
  destructive = false,
  selected,
  disabled = false,
  busy = false,
  dimmed = false,
  accessory,
  onPress,
}: ActionTileProps) {
  const ink = useInk();
  const stacked = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const card = ink.scheme ? ink.card : (washSurface ?? ink.card);
  const plain = destructive ? ink.destructive : ink.label;
  const foreground = primary ? colors.primaryActionText : plain;
  return (
    <View style={rowShare(!stacked)}>
      <PressableFeedback
        feedback="scale"
        haptic="light"
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ busy, disabled: disabled || busy, selected }}
        disabled={disabled || busy}
        focusRadius={radius.container}
        onPress={onPress}
        style={{ flexGrow: 1 }}
      >
        <View
          testID="tile-surface"
          style={{
            flexGrow: 1,
            alignItems: "center",
            backgroundColor: primary ? colors.primaryAction : card,
            borderCurve: "continuous",
            borderRadius: radius.container,
            flexDirection: stacked ? "row" : "column",
            gap: stacked ? space.md : space.xs,
            justifyContent: "center",
            minHeight: TILE_HEIGHT,
            opacity: dimmed ? pressed.disabledOpacity : 1,
            paddingHorizontal: stacked ? space.lg : space.sm,
            paddingVertical: space.md,
          }}
        >
          {busy ? (
            <AppActivityIndicator color={foreground} />
          ) : (
            (leading ?? (
              <SymbolView accessible={false} name={icon} size={22} tintColor={foreground} />
            ))
          )}
          <Text
            numberOfLines={stacked ? undefined : 1}
            style={{
              ...type.footnote,
              color: foreground,
              flexShrink: 1,
              fontWeight: "600",
              textAlign: "center",
            }}
          >
            {label}
          </Text>
        </View>
      </PressableFeedback>
      {accessory ? (
        <View style={{ position: "absolute", right: space.xs, top: space.xs }}>{accessory}</View>
      ) : null}
    </View>
  );
}

/** One under another at accessibility text sizes, where a third of the width breaks a word. */
export function ActionTiles({ children }: { children: ReactNode }) {
  const stacked = isAccessibilityTextSize(useWindowDimensions().fontScale);
  // An empty row would still take the gap of the page on both sides.
  if (!Children.toArray(children).length) return null;
  return (
    <View style={{ flexDirection: stacked ? "column" : "row", gap: space.sm }}>{children}</View>
  );
}
