import { Button, Host, HStack, Label } from "@expo/ui/swift-ui";
import { buttonStyle, controlSize, disabled, frame } from "@expo/ui/swift-ui/modifiers";
import { Platform } from "react-native";
import type { ScannerActionButtonProps, ScannerActionRowProps } from "./scanner-action-button";

type ScannerActionSize = NonNullable<ScannerActionButtonProps["size"]>;

const MIN_HEIGHT: Record<ScannerActionSize, number> = { compact: 44, regular: 48, large: 56 };

function NativeActionButton({
  label,
  icon,
  onPress,
  disabled: isDisabled = false,
  primary = false,
  size = "large",
  testID,
}: ScannerActionButtonProps) {
  const glass = Number.parseInt(String(Platform.Version), 10) >= 26;
  return (
    <Button
      onPress={onPress}
      testID={testID}
      modifiers={[
        buttonStyle(
          glass
            ? primary
              ? "glassProminent"
              : "glass"
            : primary
              ? "borderedProminent"
              : "bordered",
        ),
        controlSize(size === "compact" ? "small" : size),
        disabled(isDisabled),
      ]}
    >
      <Label
        title={label}
        systemImage={icon}
        modifiers={[
          frame({
            maxWidth: Infinity,
            minHeight: size === "regular" ? 24 : 28,
            maxHeight: Infinity,
          }),
        ]}
      />
    </Button>
  );
}

export function ScannerActionButton(props: ScannerActionButtonProps) {
  return (
    <Host
      style={{ minHeight: MIN_HEIGHT[props.size ?? "large"], width: "100%" }}
      matchContents={{ vertical: true }}
    >
      <NativeActionButton {...props} />
    </Host>
  );
}

/** One Host for the row: separate Hosts cannot see each other's height (#1895). */
export function ScannerActionRow({ actions, size = "large", gap = 12 }: ScannerActionRowProps) {
  return (
    <Host style={{ minHeight: MIN_HEIGHT[size], width: "100%" }} matchContents={{ vertical: true }}>
      <HStack spacing={gap}>
        {actions.map((action) => (
          <NativeActionButton key={action.label} {...action} size={size} />
        ))}
      </HStack>
    </Host>
  );
}
