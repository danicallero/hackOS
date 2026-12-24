import { useEffect, useRef } from "react";
import { promptAlert } from "@/lib/alert";
import { useLocale } from "@/lib/i18n";

/**
 * H22-H26, #935: alert text fields cannot be capitalized or disabled, so the value is upper-cased
 * and an empty one ignored on submit.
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
    promptAlert(
      heading,
      [
        { text: cancel, style: "cancel", onPress: () => latest.current.onClose() },
        {
          text: confirm,
          onPress: (value) => {
            const code = value.trim().toUpperCase();
            if (code) latest.current.onValue(code);
            latest.current.onClose();
          },
        },
      ],
      placeholder ?? undefined,
    );
  }, [visible, heading, confirm, cancel, placeholder]);

  return null;
}
