import type { FilterMenuProps } from "@/components/filter-menu-props";
import { GlassIconButton } from "@/components/glass-icon-button";
import { NativeFilterMenu } from "@/components/native-filter-menu";
import { FILTER_SYMBOL, filterShape, singleFilterLabel } from "@/lib/filter-shape";
import { colors } from "@/theme/colors";

/** H55: a menu, or one press when there is a single option. */
export function FilterMenu(filter: FilterMenuProps) {
  const shape = filterShape(filter);
  if (shape === "none") return null;
  if (shape === "menu") return <NativeFilterMenu {...filter} />;
  return (
    <GlassIconButton
      accessibilityLabel={singleFilterLabel(filter, shape)}
      accessibilityState={{ selected: shape.selected }}
      icon={FILTER_SYMBOL}
      onPress={() => filter.onSelect(shape.id)}
      tintColor={shape.selected ? colors.accent : undefined}
    />
  );
}
