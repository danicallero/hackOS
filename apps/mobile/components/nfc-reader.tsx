import { useIsFocused } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { NfcReadCard } from "@/components/nfc-read-card";
import { alert } from "@/lib/alert";
import { useLocale } from "@/lib/i18n";
import { startNfcRead } from "@/lib/nfc-reader";

export function NfcReader({
  visible,
  claimBadge = false,
  showAndroidOverlay = true,
  continuous = false,
  onValue,
  onClose,
}: {
  visible: boolean;
  claimBadge?: boolean;
  showAndroidOverlay?: boolean;
  continuous?: boolean;
  onValue: (uid: string, info: { claimFailed: boolean }) => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const focused = useIsFocused();
  const [readKey, setReadKey] = useState(0);
  const callbacks = useRef({ onValue, onClose });
  callbacks.current = { onValue, onClose };
  const message = t("scannerNfcPrompt");
  useEffect(() => {
    if (!visible) return;
    if (!focused) {
      callbacks.current.onClose();
      return;
    }
    let active = true;
    let repeat: ReturnType<typeof setTimeout> | undefined;
    const session = startNfcRead(message, { claimBadge });
    const background = AppState.addEventListener("change", (state) => {
      if (state === "background") {
        active = false;
        session.cancel();
        callbacks.current.onClose();
      }
    });
    void session.result
      .then((uid) => {
        if (!active) return;
        if (uid) callbacks.current.onValue(uid, { claimFailed: session.claimFailed() });
        if (uid && continuous && Platform.OS === "android") {
          repeat = setTimeout(() => {
            if (active) setReadKey(readKey + 1);
          }, 500);
        } else callbacks.current.onClose();
      })
      .catch((error: unknown) => {
        if (!active) return;
        const key = error instanceof Error ? error.message : "";
        const errorKey =
          key === "scannerNfcUnavailable" ||
          key === "scannerNfcDisabled" ||
          key === "scannerNfcInvalidTag"
            ? key
            : "scannerNfcError";
        alert(t("scannerNfcScan"), t(errorKey));
        callbacks.current.onClose();
      });
    return () => {
      active = false;
      if (repeat) clearTimeout(repeat);
      background.remove();
      session.cancel();
    };
  }, [visible, focused, claimBadge, message, t, continuous, readKey]);

  return (
    <NfcReadCard
      visible={visible && focused && showAndroidOverlay}
      title={t("scannerNfcScan")}
      message={message}
      onCancel={onClose}
    />
  );
}
