import type { ComponentProps } from "react";
import { type MenuAction, MenuView } from "@/components/app-menu";
import { MenuRow } from "@/components/native-ui";

/** A row that picks one of a few values from a menu, saved as it is picked. */
export function PickRow({
  label,
  detail,
  value,
  icon,
  symbol,
  saving,
  options,
  onSelect,
}: {
  label: string;
  detail?: string;
  value: string;
  icon?: ComponentProps<typeof MenuRow>["icon"];
  symbol?: ComponentProps<typeof MenuRow>["symbol"];
  saving: boolean;
  options: { id: string; title: string; selected: boolean; disabled?: boolean }[];
  onSelect: (id: string) => void;
}) {
  return (
    <MenuRow
      label={label}
      detail={detail}
      value={value}
      icon={icon}
      symbol={symbol}
      busy={saving}
      menu={(trigger) => (
        <MenuView
          accessibilityLabel={`${label}, ${value}`}
          actions={options.map(
            (option): MenuAction => ({
              id: option.id,
              title: option.title,
              state: option.selected ? "on" : "off",
              attributes: saving || option.disabled ? { disabled: true } : undefined,
            }),
          )}
          onPressAction={({ nativeEvent }) => onSelect(nativeEvent.event)}
        >
          {trigger}
        </MenuView>
      )}
    />
  );
}
