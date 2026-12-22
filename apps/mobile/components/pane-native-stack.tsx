import type { NativeStackNavigationOptions } from "expo-router/native-stack";
import type { ReactNode } from "react";

export interface PaneNativeStackProps {
  enabled: boolean;
  rootOptions: NativeStackNavigationOptions;
  pushed?: {
    open: boolean;
    onClose: () => void;
    options?: NativeStackNavigationOptions;
    render: () => ReactNode;
  };
  bleedRight?: number;
  transparent?: boolean;
  /** Its scroll view should be the direct child. */
  children: ReactNode;
}

export const NATIVE_PANE_STACK = false;

export function PaneNativeStack({ children }: PaneNativeStackProps) {
  return <>{children}</>;
}

export const PANE_BLEED_OVERSHOOT = 48;
