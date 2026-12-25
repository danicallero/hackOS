import { ControlGroup, Host, Label, Menu, RNHostView, Section, Toggle } from "@expo/ui/swift-ui";
import { foregroundStyle, menuActionDismissBehavior } from "@expo/ui/swift-ui/modifiers";
import { View } from "react-native";
import type { FilterMenuProps } from "@/components/filter-menu";
import { GlassCircle } from "@/components/glass-icon-button";
import { SymbolView } from "@/components/symbol";
import { colors } from "@/theme/colors";
import { MIN_TARGET } from "@/theme/tokens";

/** #1944: at 44 points UIKit leaves the control out of a bar item that shares its surface with search. */
const BAR_ITEM_SIZE = 48;

const symbolName = (icon: FilterMenuProps["items"][number]["icon"]) =>
  typeof icon === "string" ? icon : undefined;

export function FilterMenu({
  items,
  accessibilityLabel,
  active,
  onSelect,
  colorScheme = "auto",
  embedded = false,
}: FilterMenuProps) {
  const sections = items.reduce<
    Array<{ title: string | undefined; items: FilterMenuProps["items"] }>
  >((groups, item) => {
    const group = groups.find((section) => section.title === item.section);
    if (group) group.items.push(item);
    else groups.push({ title: item.section, items: [item] });
    return groups;
  }, []);
  const renderItems = (rows: FilterMenuProps["items"]) =>
    rows.map((item) => (
      <Toggle
        key={item.id}
        label={item.label}
        systemImage={symbolName(item.icon)}
        isOn={item.selected}
        onIsOnChange={() => onSelect(item.id)}
        modifiers={item.closes ? [] : [menuActionDismissBehavior("disabled")]}
      />
    ));
  const submenuSymbol = (rows: FilterMenuProps["items"], name: string) => {
    const own = rows.filter((item) => item.submenu === name);
    return own.some((item) => item.marksSelection && item.selected)
      ? "checkmark"
      : symbolName(own.find((item) => item.submenuIcon)?.submenuIcon);
  };
  const renderRows = (rows: FilterMenuProps["items"]) => {
    const names = [...new Set(rows.flatMap((item) => (item.submenu ? [item.submenu] : [])))];
    return [
      ...renderItems(rows.filter((item) => !item.submenu)),
      ...names.map((name) => (
        <Menu
          key={rows.find((item) => item.submenu === name)?.id}
          label={
            <Label
              title={name}
              systemImage={submenuSymbol(rows, name)}
              modifiers={[foregroundStyle({ type: "hierarchical", style: "primary" })]}
            />
          }
        >
          {renderItems(rows.filter((item) => item.submenu === name))}
        </Menu>
      )),
    ];
  };
  const renderChoice = (rows: FilterMenuProps["items"], title: string | undefined) => (
    <ControlGroup key={title ?? "choice"} label={title}>
      {rows.map((item) => (
        <Toggle
          key={item.id}
          label={item.label}
          systemImage={symbolName(item.icon)}
          isOn={item.selected}
          onIsOnChange={() => onSelect(item.id)}
          modifiers={[menuActionDismissBehavior("disabled")]}
        />
      ))}
    </ControlGroup>
  );
  const renderSection = (section: (typeof sections)[number]) => {
    if (section.items.every((item) => item.choice)) {
      // Directly in the menu, not inside a Section: only there SwiftUI draws the group as side-by-side buttons with the title under the symbol.
      return renderChoice(section.items, section.title);
    }
    return section.title ? (
      <Section key={section.title} title={section.title}>
        {renderRows(section.items)}
      </Section>
    ) : (
      <Section key="ungrouped">{renderRows(section.items)}</Section>
    );
  };
  const size = embedded ? BAR_ITEM_SIZE : MIN_TARGET;
  const content = (
    <View style={{ width: size, height: size }}>
      <Host
        colorScheme={colorScheme === "auto" ? undefined : colorScheme}
        matchContents
        style={{ width: size, height: size }}
        ignoreSafeArea="all"
      >
        <Menu
          modifiers={[menuActionDismissBehavior("disabled")]}
          label={
            <RNHostView matchContents>
              <View
                accessible
                accessibilityRole="button"
                accessibilityLabel={accessibilityLabel}
                accessibilityState={{ selected: active }}
                style={{
                  width: size,
                  height: size,
                  justifyContent: "center",
                  alignItems: "center",
                }}
              >
                <SymbolView
                  accessible={false}
                  name="line.3.horizontal.decrease"
                  size={19}
                  weight="semibold"
                  tintColor={
                    active ? colors.accent : colorScheme === "dark" ? "white" : colors.label
                  }
                />
              </View>
            </RNHostView>
          }
        >
          {sections.map(renderSection)}
        </Menu>
      </Host>
    </View>
  );
  return embedded ? content : <GlassCircle colorScheme={colorScheme}>{content}</GlassCircle>;
}
