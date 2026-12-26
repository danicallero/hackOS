import type { ReactElement } from "react";
import { MenuView } from "@/components/app-menu";

export interface ChannelMenuProps {
  /** What the menu's button says to a screen reader. */
  label: string;
  /** The channels a type can use: checked when on, greyed out when they cannot change. */
  items: Array<{ id: string; label: string; selected: boolean; disabled?: boolean }>;
  /** Clears every channel at once; checked when none is on. */
  offLabel: string;
  onToggle: (id: string) => void;
  onOff: () => void;
  children: ReactElement;
}

/** H51: a type's channels. Android's menu closes after each choice; iOS keeps it open. */
export function ChannelMenu({
  label,
  items,
  offLabel,
  onToggle,
  onOff,
  children,
}: ChannelMenuProps) {
  const anyOn = items.some((item) => item.selected && !item.disabled);
  const channels = items.map((item) => ({
    id: item.id,
    title: item.label,
    state: (item.selected ? "on" : "off") as "on" | "off",
    attributes: { disabled: item.disabled },
  }));
  return (
    <MenuView
      accessibilityLabel={label}
      actions={[
        { id: "off", title: offLabel, state: anyOn ? "off" : "on" },
        { id: "channels", title: "", displayInline: true, subactions: channels },
      ]}
      onPressAction={({ nativeEvent }) => {
        if (nativeEvent.event === "off") onOff();
        else onToggle(nativeEvent.event);
      }}
    >
      {children}
    </MenuView>
  );
}
