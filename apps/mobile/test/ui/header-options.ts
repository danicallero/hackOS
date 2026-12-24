import type { ReactElement } from "react";
import type { HeaderAction, HeaderButton } from "@/components/header-actions";

type Bar = ReactElement<{ actions?: HeaderAction[]; children?: Bar }>;

/** The buttons a screen gave the native header, as `HeaderActions` draws them without glass. */
export function drawnButtons(bar: (() => ReactElement) | undefined): HeaderButton[] {
  let element = bar?.() as Bar | undefined;
  while (element && !element.props.actions) element = element.props.children;
  return (element?.props.actions ?? []) as HeaderButton[];
}
