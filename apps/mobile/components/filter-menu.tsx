import { View } from "react-native";
import { GlassCircle } from "@/components/glass-icon-button";
import { AndroidFilterMenu } from "@/components/native-ui";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { colors } from "@/theme/colors";
import { MIN_TARGET } from "@/theme/tokens";

export interface FilterMenuProps {
  items: Array<{
    id: string;
    label: string;
    icon?: SymbolViewProps["name"];
    selected: boolean;
    section?: string;
    choice?: boolean;
    submenu?: string;
    /** Symbol of the submenu row; it becomes a checkmark while any row of the submenu is selected. */
    submenuIcon?: SymbolViewProps["name"];
    marksSelection?: boolean;
    /** Picking this row dismisses the menu; by default it stays open for further toggles. */
    closes?: boolean;
  }>;
  accessibilityLabel: string;
  active: boolean;
  onSelect: (id: string) => void;
}

export function FilterMenu({ items, accessibilityLabel, active, onSelect }: FilterMenuProps) {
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
          name="line.3.horizontal.decrease"
          size={19}
          weight="semibold"
          tintColor={active ? colors.accent : colors.label}
        />
      </AndroidFilterMenu>
    </View>
  );
  return <GlassCircle>{content}</GlassCircle>;
}
