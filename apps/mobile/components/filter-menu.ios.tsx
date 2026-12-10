import { Host, Label, Menu, Picker, RNHostView, Section, Toggle } from "@expo/ui/swift-ui";
import {
  labelStyle,
  menuActionDismissBehavior,
  pickerStyle,
  tag,
} from "@expo/ui/swift-ui/modifiers";
import { View } from "react-native";
import type { FilterMenuProps } from "@/components/filter-menu";
import { GlassView } from "@/components/glass-view";
import { SymbolView } from "@/components/symbol";
import { colors } from "@/theme/colors";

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
        modifiers={[menuActionDismissBehavior("disabled")]}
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
        <Menu key={rows.find((item) => item.submenu === name)?.id} label={name}>
          {renderItems(rows.filter((item) => item.submenu === name))}
        </Menu>
      )),
    ];
  };
  const renderChoice = (rows: FilterMenuProps["items"], title: string | undefined) => (
    <Picker
      key={title ?? "choice"}
      label={title}
      selection={rows.find((item) => item.selected)?.id}
      onSelectionChange={(id: string) => onSelect(id)}
      modifiers={[
        pickerStyle("palette"),
        controlSize("large"),
        menuActionDismissBehavior("disabled"),
      ]}
    >
      {rows.map((item) => (
        <Label
          key={item.id}
          title={item.label}
          systemImage={symbolName(item.icon)}
          modifiers={[labelStyle("titleAndIcon"), tag(item.id)]}
        />
      ))}
    </Picker>
  );
  const renderSection = (section: (typeof sections)[number]) => {
    if (section.items.every((item) => item.choice)) {
      // Directly in the menu, not inside a Section: only there SwiftUI draws the palette as buttons.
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
  const content = (
    <View style={{ width: 48, height: 48 }}>
      <Host
        colorScheme={colorScheme === "auto" ? undefined : colorScheme}
        matchContents
        style={{ width: 48, height: 48 }}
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
                style={{ width: 48, height: 48, justifyContent: "center", alignItems: "center" }}
              >
                <SymbolView
                  accessible={false}
                  name="line.3.horizontal.decrease"
                  size={19}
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
  return embedded ? (
    content
  ) : (
    <GlassView
      colorScheme={colorScheme}
      glassEffectStyle="regular"
      isInteractive
      style={{ width: 48, height: 48, borderRadius: 24 }}
    >
      {content}
    </GlassView>
  );
}
