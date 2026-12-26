import { Button, Host, HStack, Image, Label, Text, VStack } from "@expo/ui/swift-ui";
import {
  accessibilityHidden,
  buttonBorderShape,
  buttonStyle,
  controlSize,
  disabled,
  dynamicTypeSize,
  font,
  frame,
  multilineTextAlignment,
  padding,
} from "@expo/ui/swift-ui/modifiers";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import type { ScannerActionButtonProps, ScannerActionRowProps } from "./scanner-action-button";

type ScannerActionSize = NonNullable<ScannerActionButtonProps["size"]>;

/** Android's 6 pt inset: a small SwiftUI button keeps 10, too much for a third of a narrow pane. */
const COMPACT_INSET_CORRECTION = -4;
/** 17 pt, as React Native scales the footnote; SwiftUI's next step is 19 and splits "personas" (#1907). */
const COMPACT_TEXT_CAP = dynamicTypeSize({ max: "xxLarge" });

const MIN_HEIGHT: Record<ScannerActionSize, number> = { compact: 56, regular: 48, large: 56 };

function NativeActionButton({
  label,
  icon,
  onPress,
  disabled: isDisabled = false,
  primary = false,
  size = "large",
  testID,
}: ScannerActionButtonProps) {
  const glass = isRealLiquidGlassAvailable();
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
        ...(size === "compact" ? [buttonBorderShape("roundedRectangle", 20)] : []),
        disabled(isDisabled),
      ]}
    >
      {size === "compact" ? (
        <VStack
          spacing={2}
          modifiers={[
            padding({ horizontal: COMPACT_INSET_CORRECTION, vertical: 4 }),
            frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: "top" }),
          ]}
        >
          {icon ? (
            <Image
              systemName={icon}
              size={17}
              modifiers={[frame({ height: 20 }), accessibilityHidden()]}
            />
          ) : null}
          <Text
            modifiers={[
              font({ textStyle: "footnote", weight: "semibold" }),
              multilineTextAlignment("center"),
              COMPACT_TEXT_CAP,
            ]}
          >
            {label}
          </Text>
        </VStack>
      ) : (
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
      )}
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
