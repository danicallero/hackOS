import { Host, Label, Menu, Picker, RNHostView, Section, Toggle } from "@expo/ui/swift-ui";
import { menuActionDismissBehavior, pickerStyle, tag } from "@expo/ui/swift-ui/modifiers";
import { View } from "react-native";
import type { FilterMenuProps } from "@/components/filter-menu";
import { GlassView } from "@/components/glass-view";
import { SymbolView } from "@/components/symbol";
import { colors } from "@/theme/colors";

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
        systemImage={typeof item.icon === "string" ? item.icon : undefined}
        isOn={item.selected}
        onIsOnChange={() => onSelect(item.id)}
        modifiers={[menuActionDismissBehavior("disabled")]}
      />
    ));
  const renderSection = (section: (typeof sections)[number]) => {
    const choices = section.items.every((item) => item.choice);
    if (choices) {
      const selected = section.items.find((item) => item.selected);
      return (
        <Picker
          key={section.title ?? "choice"}
          label={section.title}
          selection={selected?.id}
          onSelectionChange={(id: string) => onSelect(id)}
          modifiers={[pickerStyle("palette"), menuActionDismissBehavior("disabled")]}
        >
          {section.items.map((item) => (
            <Label
              key={item.id}
              title={item.label}
              systemImage={typeof item.icon === "string" ? item.icon : undefined}
              modifiers={[tag(item.id)]}
            />
          ))}
        </Picker>
      );
    }
    if (section.items.every((item) => item.nested) && section.title) {
      return (
        <Menu key={section.title} label={section.title}>
          {renderItems(section.items)}
        </Menu>
      );
    }
    return section.title ? (
      <Section key={section.title} title={section.title}>
        {renderItems(section.items)}
      </Section>
    ) : (
      <Section key="ungrouped">{renderItems(section.items)}</Section>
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
