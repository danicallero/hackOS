import { Pressable, Text, TextInput, type TextInputProps, View } from "react-native";

/** Plain stand-ins for `components/native-ui` that keep labels, roles and disabled states. */
export const nativeUi = {
  GroupTitle: ({ title }: { title: string }) => <Text accessibilityRole="header">{title}</Text>,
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
  FieldInput: (props: TextInputProps) => <TextInput {...props} />,
  FieldRow: ({
    label,
    error,
    children,
  }: {
    label: string;
    error?: string | null;
    children: React.ReactNode;
  }) => (
    <View>
      <Text>{label}</Text>
      {children}
      {error ? <Text>{error}</Text> : null}
    </View>
  ),
  InfoRow,
  MenuRow: ({
    label,
    value,
    menu,
  }: {
    label: string;
    value: string;
    menu: (trigger: React.ReactElement) => React.ReactNode;
  }) => (
    <View>
      <Text>{label}</Text>
      {menu(
        <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${value}`}>
          <Text>{value}</Text>
        </Pressable>,
      )}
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

/** A row's name and role are what a screen test presses; its looks have a test of their own. */
export function InfoRow({
  label,
  value = "",
  external,
  expanded,
  onPress,
}: {
  label: string;
  value?: string;
  external?: boolean;
  expanded?: boolean;
  onPress?: () => void;
}) {
  const texts = (
    <>
      <Text>{label}</Text>
      <Text>{value}</Text>
    </>
  );
  if (!onPress) return <View>{texts}</View>;
  return (
    <Pressable
      accessibilityLabel={value ? `${label}, ${value}` : label}
      accessibilityRole={external ? "link" : "button"}
      accessibilityState={{ expanded }}
      onPress={onPress}
    >
      {texts}
    </Pressable>
  );
}
