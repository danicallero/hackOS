import { View } from "react-native";
import type { FilterMenuProps } from "@/components/filter-menu-props";
import { GlassCircle } from "@/components/glass-icon-button";
import { AndroidFilterMenu } from "@/components/native-ui";
import { SymbolView } from "@/components/symbol";
import { FILTER_SYMBOL } from "@/lib/filter-shape";
import { colors } from "@/theme/colors";
import { MIN_TARGET } from "@/theme/tokens";

/** iOS resolves native-filter-menu.ios.tsx instead. */
export function NativeFilterMenu({ items, accessibilityLabel, active, onSelect }: FilterMenuProps) {
  const content = (
    <View style={{ width: MIN_TARGET, height: MIN_TARGET }}>
      <AndroidFilterMenu
        accessibilityLabel={accessibilityLabel}
        active={active}
        items={items.map((item) => ({
          ...item,
          icon: typeof item.icon === "string" ? item.icon : undefined,
          submenuIcon: typeof item.submenuIcon === "string" ? item.submenuIcon : undefined,
        }))}
        onSelect={onSelect}
        closeOnSelect={false}
      >
        <SymbolView
          accessible={false}
          name={FILTER_SYMBOL}
          size={19}
          weight="semibold"
          tintColor={active ? colors.accent : colors.label}
        />
      </AndroidFilterMenu>
    </View>
  );
  return <GlassCircle>{content}</GlassCircle>;
}
