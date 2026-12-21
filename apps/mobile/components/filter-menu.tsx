import { View } from "react-native";
import { GlassView, type GlassViewProps } from "@/components/glass-view";
import { AndroidFilterMenu } from "@/components/native-ui";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { colors } from "@/theme/colors";
import { radius } from "@/theme/tokens";

export interface FilterMenuProps {
  items: Array<{
    id: string;
    label: string;
    icon?: SymbolViewProps["name"];
    selected: boolean;
    section?: string;
    /** Rows sharing a name collapse into one submenu of their section on iOS. */
    /** Single choice among the section's rows, drawn as side-by-side buttons on iOS. */
    choice?: boolean;
    submenu?: string;
    /** Symbol of the submenu row; it becomes a checkmark while any row of the submenu is selected. */
    submenuIcon?: SymbolViewProps["name"];
    marksSelection?: boolean;
    /** Picking this row dismisses the menu; by default it stays open for further toggles. */
    closes?: boolean;
  }>;
  colorScheme?: GlassViewProps["colorScheme"];
  /** Use the surrounding native toolbar background instead of adding another surface. */
  embedded?: boolean;
  accessibilityLabel: string;
  active: boolean;
  onSelect: (id: string) => void;
}

export function FilterMenu({
  items,
  accessibilityLabel,
  active,
  onSelect,
  colorScheme = "auto",
  embedded = false,
}: FilterMenuProps) {
  const content = (
    <View style={{ width: 48, height: 48 }}>
      <AndroidFilterMenu
        accessibilityLabel={accessibilityLabel}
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
          tintColor={active ? colors.accent : colorScheme === "dark" ? "white" : colors.label}
        />
      </AndroidFilterMenu>
    </View>
  );
  return embedded ? (
    content
  ) : (
    <GlassView
      colorScheme={colorScheme}
      glassEffectStyle="regular"
      isInteractive
      style={{ width: 48, height: 48, borderRadius: radius.full }}
    >
      {content}
    </GlassView>
  );
}
