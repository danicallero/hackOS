import { Pressable, Text, View } from "react-native";

/** Plain stand-ins for `components/native-ui` that keep labels, roles and disabled states. */
export const nativeUi = {
  ROW_ICON_INSET: 58,
  RowIcon: () => null,
  ACTION_HEIGHT: 50,
  ActionButton: ({
    busy,
    disabled,
    label,
    accessibilityLabel = label,
    onPress,
    testID,
  }: {
    busy?: boolean;
    disabled?: boolean;
    label: string;
    accessibilityLabel?: string;
    onPress: () => void;
    testID?: string;
  }) => (
    <Pressable
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ busy, disabled: busy || disabled }}
      disabled={busy || disabled}
      onPress={onPress}
    >
      <Text>{label}</Text>
    </Pressable>
  ),
  AndroidStatusBarScrim: () => null,
  EmptyState: ({
    title,
    action,
  }: {
    title: string;
    action?: { label: string; onPress: () => void };
  }) => (
    <View>
      <Text>{title}</Text>
      {action ? (
        <Pressable
          accessibilityLabel={action.label}
          accessibilityRole="button"
          onPress={action.onPress}
        />
      ) : null}
    </View>
  ),
  InfoRow: ({ label, value }: { label: string; value: string }) => (
    <View>
      <Text>{label}</Text>
      <Text>{value}</Text>
    </View>
  ),
  Section: ({
    title,
    footer,
    children,
  }: {
    title?: string;
    footer?: string;
    children: React.ReactNode;
  }) => (
    <View>
      {title ? <Text>{title}</Text> : null}
      {children}
      {footer ? <Text>{footer}</Text> : null}
    </View>
  ),
  Separator: () => <View />,
  StatusPill: ({ children }: { children: React.ReactNode }) => <Text>{children}</Text>,
};
