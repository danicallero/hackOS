import { UI_TEST_IDS } from "@hackos/shared/ui-test-ids";
import { useEffect, useRef, useState } from "react";
import { Keyboard, Platform, Text, View } from "react-native";
import { InkTextInput } from "@/components/ink-text-input";
import { useDialogCardColors } from "@/components/native-ui";
import { TapSurface } from "@/components/pressable-feedback";
import { ScannerCodeEntryActions } from "@/components/scanner-code-entry-actions";
import { WindowModal } from "@/components/window-modal";
import { useLocale } from "@/lib/i18n";
import { useRouterTabBarBottomInset } from "@/lib/router-tabs-inset";
import { typedCode } from "@/lib/typed-code";
import { colors, radius, type } from "@/theme";

/** H22-H26, #935: Android only; iOS prompts natively (`scanner-code-entry.ios.tsx`). */
export function ScannerCodeCard({
  visible,
  onValue,
  onClose,
  submitLabel,
  title,
  placeholder,
}: {
  visible: boolean;
  onValue: (value: string) => void;
  onClose: () => void;
  submitLabel?: string;
  title?: string;
  /** `null` leaves the field empty. */
  placeholder?: string | null;
}) {
  const { t } = useLocale();
  const fill = useDialogCardColors();
  const heading = title ?? t("scannerManualEntryTitle");
  const hint = placeholder ?? null;
  const bottomInset = useRouterTabBarBottomInset();
  const [code, setCode] = useState("");
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const submitted = useRef(false);
  useEffect(() => {
    if (!visible) {
      setCode("");
      submitted.current = false;
      setKeyboardHeight(0);
    }
  }, [visible]);
  useEffect(() => {
    if (!visible) return;
    // Android draws edge-to-edge, so the modal is never resized for a docked
    // keyboard; it only reports the "did" events (#935).
    const ios = Platform.OS === "ios";
    const show = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", (event) =>
      setKeyboardHeight(event.endCoordinates.height),
    );
    const hide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () =>
      setKeyboardHeight(0),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, [visible]);
  function submit() {
    const value = typedCode(code);
    if (!value || submitted.current) return;
    submitted.current = true;
    onValue(value);
    onClose();
  }
  const cardStyle = {
    borderCurve: "continuous" as const,
    // H22-H26
    borderRadius: radius.sheet,
    maxWidth: 390,
    overflow: "hidden" as const,
    width: "100%" as const,
  };
  const body = (
    <View accessibilityViewIsModal style={{ padding: 16, gap: 16 }}>
      <Text accessibilityRole="header" style={[type.headline, { color: colors.label }]}>
        {heading}
      </Text>
      <InkTextInput
        testID={UI_TEST_IDS.scanner.manualCode}
        accessibilityLabel={heading}
        autoCapitalize="characters"
        autoCorrect={false}
        autoFocus
        value={code}
        onChangeText={setCode}
        onSubmitEditing={submit}
        placeholder={hint ?? undefined}
        returnKeyType="done"
        style={{
          backgroundColor: fill.field,
          borderCurve: "continuous",
          borderRadius: radius.control,
          color: colors.label,
          ...type.body,
          minHeight: 48,
          paddingHorizontal: 16,
          paddingVertical: 12,
        }}
      />
      <ScannerCodeEntryActions
        cancelLabel={t("cancel")}
        submitLabel={submitLabel ?? t("scannerRegister")}
        disabled={!code.trim()}
        testID={UI_TEST_IDS.scanner.manualSubmit}
        onCancel={onClose}
        onSubmit={submit}
      />
    </View>
  );
  return (
    <WindowModal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
      <TapSurface
        accessibilityLabel={t("close")}
        accessibilityRole="button"
        onPress={onClose}
        style={{ backgroundColor: colors.scrim, position: "absolute", inset: 0 }}
      />
      <View
        pointerEvents="box-none"
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          paddingHorizontal: 20,
          alignItems: "center",
          bottom: keyboardHeight > 0 ? keyboardHeight + 24 : bottomInset + 40,
        }}
      >
        <View style={[cardStyle, { backgroundColor: fill.card }]}>{body}</View>
      </View>
    </WindowModal>
  );
}
