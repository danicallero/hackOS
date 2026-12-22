import type { MenuAction, MenuComponentProps, MenuComponentRef } from "@expo/ui/community/menu";
import type { ReactNode, Ref } from "react";

/** #934, #935: brand marks SF Symbols lacks. */
export type AppMenuAction = Omit<MenuAction, "subactions"> & {
  subactions?: AppMenuAction[];
  assetImage?: string;
  glyph?: ReactNode;
};

export type AppMenuProps = Omit<MenuComponentProps, "actions"> & {
  actions: AppMenuAction[];
  ref?: Ref<MenuComponentRef>;
};
