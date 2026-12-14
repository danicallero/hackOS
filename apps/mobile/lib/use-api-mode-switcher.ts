import { useCallback, useEffect, useRef } from "react";
import { alert } from "@/lib/alert";
import { useApiMode } from "@/lib/api-mode";
import { useLocale } from "@/lib/i18n";

const TAPS_TO_REVEAL = 7;
const TAP_WINDOW_MS = 2_000;

/**
 * The hidden way to point the app at the other server: tap the version label
 * seven times in two seconds. Call the returned function on each tap; the
 * seventh asks to switch (sign-in, and the update screen, where nothing else
 * is reachable).
 */
export function useApiModeSwitcher(): () => void {
  const { t } = useLocale();
  const { mode, setMode } = useApiMode();
  const taps = useRef(0);
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timeout.current) clearTimeout(timeout.current);
    },
    [],
  );

  return useCallback(() => {
    taps.current += 1;
    if (timeout.current) clearTimeout(timeout.current);
    timeout.current = setTimeout(() => {
      taps.current = 0;
    }, TAP_WINDOW_MS);
    if (taps.current < TAPS_TO_REVEAL) return;
    taps.current = 0;
    alert(
      t("apiModeTitle"),
      mode === "development" ? t("apiModeProductionBody") : t("apiModeDevelopmentBody"),
      [
        { text: t("cancel"), style: "cancel" },
        {
          text: t("apiModeSwitch"),
          onPress: () => {
            void setMode(mode === "development" ? "production" : "development").catch((error) => {
              alert(
                t("apiModeTitle"),
                `${t("apiModeSwitchError")}\n${error instanceof Error ? error.message : String(error)}`,
              );
            });
          },
        },
      ],
    );
  }, [mode, setMode, t]);
}
