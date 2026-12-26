import { isLanguage, LANGUAGES, type Language } from "@hackos/shared/locale";
import { requireOptionalNativeModule } from "expo";
import { Platform, Settings } from "react-native";

type LocalizationModule = { getLocales: () => { languageCode: string | null }[] };

// Optional: a binary built before expo-localization was added must keep opening.
const localization = requireOptionalNativeModule<LocalizationModule>("ExpoLocalization");

/**
 * UserDefaults rather than SecureStore: uninstalling must drop it together with the iOS setting it
 * is compared with, and the keychain outlives the app.
 */
const APPLIED_LANGUAGE = "hackosAppliedLanguage";

/** iOS has no Galician, so its own controls take the next language in the list (#1918). */
const APPLE_LANGUAGES: Record<Language, Language[]> = {
  en: ["en"],
  es: ["es"],
  gl: ["gl", "es"],
};

/**
 * iOS is read from the same settings snapshot the applied language is in: a live read can still
 * return the previous list right after a write.
 */
function preferredLanguages(): string[] {
  if (Platform.OS !== "ios") {
    return localization?.getLocales().map((locale) => locale.languageCode ?? "") ?? [];
  }
  const stored: unknown = Settings.get("AppleLanguages");
  return Array.isArray(stored) ? stored.map((tag) => String(tag).split(/[-_]/)[0] ?? "") : [];
}

/** The language the system runs hackOS in: the phone's, or the one chosen for the app in iOS. */
export function systemLanguage(): Language {
  return preferredLanguages().find(isLanguage) ?? LANGUAGES.EN;
}

/**
 * H7, #1918. The language picked for hackOS in the iOS Settings app after the account's was last
 * applied; null when nobody picked one there.
 */
export function languageChosenInSettings(): Language | null {
  if (Platform.OS !== "ios") return null;
  const applied = Settings.get(APPLIED_LANGUAGE);
  const current = systemLanguage();
  return isLanguage(applied) && current !== applied ? current : null;
}

/** iOS reads `AppleLanguages` when the app starts, so its controls change on the next launch. */
export function applyLanguageToSystem(language: Language): void {
  if (Platform.OS !== "ios") return;
  const languages = APPLE_LANGUAGES[language];
  if (
    Settings.get(APPLIED_LANGUAGE) === language &&
    JSON.stringify(Settings.get("AppleLanguages")) === JSON.stringify(languages)
  ) {
    return;
  }
  Settings.set({ AppleLanguages: languages, [APPLIED_LANGUAGE]: language });
}

/** The next account to sign in brings its own language. */
export function forgetAppliedLanguage(): void {
  if (Platform.OS === "ios") Settings.set({ [APPLIED_LANGUAGE]: null });
}
