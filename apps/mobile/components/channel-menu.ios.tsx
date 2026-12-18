import { Button, Divider, Host, Menu, RNHostView, Section, Toggle } from "@expo/ui/swift-ui";
import { disabled, menuActionDismissBehavior } from "@expo/ui/swift-ui/modifiers";
import type { ChannelMenuProps } from "@/components/channel-menu";

/**
 * H51: a type's channels in a SwiftUI menu that stays open while they are switched, as the
 * filters' menus do; Off, which clears them all, closes it.
 */
export function ChannelMenu({
  items,
  offLabel,
  header,
  onToggle,
  onOff,
  children,
}: ChannelMenuProps) {
  const anyOn = items.some((item) => item.selected && !item.disabled);
  const toggles = items.map((item) => (
    <Toggle
      key={item.id}
      label={item.label}
      isOn={item.selected}
      onIsOnChange={() => onToggle(item.id)}
      modifiers={[menuActionDismissBehavior("disabled"), disabled(Boolean(item.disabled))]}
    />
  ));
  return (
    <Host matchContents ignoreSafeArea="all">
      <Menu label={<RNHostView matchContents>{children}</RNHostView>}>
        <Button label={offLabel} systemImage={anyOn ? undefined : "checkmark"} onPress={onOff} />
        <Divider />
        {header ? <Section title={header}>{toggles}</Section> : toggles}
      </Menu>
    </Host>
  );
}
