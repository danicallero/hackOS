import { type MenuAction, MenuView } from "@expo/ui/community/menu";
import type { AppMenuProps } from "@/components/app-menu-types";

export function AssetImageMenu(props: AppMenuProps) {
  return <MenuView {...props} actions={props.actions as MenuAction[]} />;
}
