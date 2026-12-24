import { useEffect, useRef } from "react";
import { Alert } from "react-native";
import { useLocale } from "@/lib/i18n";
import { typedCode } from "@/lib/typed-code";

/**
 * H22-H26, #935: alert text fields cannot be capitalized or disabled, so an empty value is
 * ignored on submit.
 */
export function ScannerCodeEntry({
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
  placeholder?: string | null;
}) {
  const { t } = useLocale();
  const latest = useRef({ onValue, onClose });
  latest.current = { onValue, onClose };
  const heading = title ?? t("scannerManualEntryTitle");
  const confirm = submitLabel ?? t("scannerRegister");
  const cancel = t("cancel");

  useEffect(() => {
    if (!visible) return;
    Alert.prompt(
      heading,
      placeholder ?? undefined,
      [
        { text: cancel, style: "cancel", onPress: () => latest.current.onClose() },
        {
          text: confirm,
          isPreferred: true,
          onPress: (value?: string) => {
            const code = typedCode(value);
            if (code) latest.current.onValue(code);
            latest.current.onClose();
          },
        },
      ],
      "plain-text",
    );
  }, [visible, heading, confirm, cancel, placeholder]);

  return null;
}
