import { ActionTile, type ActionTileProps, ActionTiles } from "@/components/action-tile";
import { ActionButton } from "@/components/native-ui";

export type ActivityAction = Pick<
  ActionTileProps,
  "icon" | "label" | "accessibilityLabel" | "selected" | "primary" | "onPress"
> & { key: string };

/** H45: a lone action is a wide button, not an orphan tile. */
export function ActivityActions({ actions }: { actions: ActivityAction[] }) {
  if (actions.length === 0) return null;
  const [only] = actions;
  if (only && actions.length === 1) {
    return (
      <ActionButton
        variant={only.primary ? "filled" : "quiet"}
        icon={only.icon}
        label={only.label}
        accessibilityLabel={only.accessibilityLabel}
        accessibilityState={{ selected: only.selected }}
        onPress={only.onPress}
      />
    );
  }
  return (
    <ActionTiles>
      {actions.map(({ key, ...action }) => (
        <ActionTile key={key} {...action} />
      ))}
    </ActionTiles>
  );
}
