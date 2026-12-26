import { useEffect } from "react";
import { saveAccountLanguage } from "@/lib/account-language";
import { isSupportedLanguage, useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { retryOnForeground } from "@/lib/retry-on-foreground";
import { registerSignOutListener } from "@/lib/sign-out-events";
import {
  applyLanguageToSystem,
  forgetAppliedLanguage,
  languageChosenInSettings,
} from "@/lib/system-language";

/**
 * H7, #1918. The account holds the language; a later choice for hackOS in the iOS Settings app is
 * saved to it.
 */
export function LanguageSync() {
  const { me, offline, refetch } = useMeContext();
  const { setLanguage } = useLocale();
  useEffect(() => registerSignOutListener(forgetAppliedLanguage), []);
  useEffect(() => {
    if (!me || !isSupportedLanguage(me.language)) return;
    const chosen = languageChosenInSettings();
    if (!chosen || chosen === me.language) {
      setLanguage(me.language);
      applyLanguageToSystem(me.language);
      return;
    }
    setLanguage(chosen);
    if (offline) return;
    return retryOnForeground(async () => {
      await saveAccountLanguage(chosen);
      await refetch();
    }, "Could not save the language chosen in Settings");
  }, [me, offline, refetch, setLanguage]);
  return null;
}
