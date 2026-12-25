import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

type MockProps = Record<string, unknown> & { children?: ReactNode };

/** `expo-router/stack` with a toolbar whose items can be found and pressed by name. */
export function stackWithToolbar() {
  const Toolbar = Object.assign(
    ({ children, placement }: MockProps) => <View testID={`toolbar-${placement}`}>{children}</View>,
    {
      Badge: ({ children }: MockProps) => <Text>{children}</Text>,
      Button: ({ children, icon: _icon, ...props }: MockProps) => (
        <Pressable accessibilityRole="button" {...props}>
          {children}
        </Pressable>
      ),
      Label: ({ children }: MockProps) => <Text>{children}</Text>,
      Menu: ({ children, icon: _icon, ...props }: MockProps) => <View {...props}>{children}</View>,
      MenuAction: ({ children, icon: _icon, ...props }: MockProps) => (
        <Pressable accessibilityRole="menuitem" {...props}>
          <Text>{children}</Text>
        </Pressable>
      ),
      Spacer: () => null,
      View: ({ children }: MockProps) => children,
    },
  );
  const Stack = { Screen: () => null, Toolbar };
  return { __esModule: true, default: Stack, Stack };
}
