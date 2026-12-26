"use client";

import commonEn from "@hackos/shared/locales/en/common.json";
import webEn from "@hackos/shared/locales/en/web.json";
import commonEs from "@hackos/shared/locales/es/common.json";
import webEs from "@hackos/shared/locales/es/web.json";
import commonGl from "@hackos/shared/locales/gl/common.json";
import webGl from "@hackos/shared/locales/gl/web.json";
import i18next from "i18next";
import { usePathname } from "next/navigation";
import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { isLanguage, LANGS, LANGUAGE_COOKIE_MAX_AGE, LANGUAGE_PREFERENCE_KEY } from "./locale";
import type { MessageKey } from "./message-key";
import { useMe } from "./session";
import type { I18nText, Language } from "./types";

export { isLanguage, LANGS, LOCALE_CODES } from "./locale";

export type { I18nText } from "./types";

export function languageName(language: Language): string {
  return { es: "Castellano", gl: "Galego", en: "English" }[language];
}

export type { MessageKey };
export type Translate = (key: MessageKey, values?: Record<string, string | number>) => string;

/** common.json holds the strings shared with mobile; it is the fallback namespace. */
const i18nInstance = i18next.createInstance();
i18nInstance.init({
  lng: "es",
  fallbackLng: "es",
  ns: ["web", "common"],
  defaultNS: "web",
  fallbackNS: "common",
  resources: {
    es: { web: webEs, common: commonEs },
    gl: { web: webGl, common: commonGl },
    en: { web: webEn, common: commonEn },
  },
  interpolation: { escapeValue: false, prefix: "{", suffix: "}" },
  returnNull: false,
  // Synchronous init avoids a flash of raw keys on first render.
  initAsync: false,
  saveMissing: process.env.NODE_ENV !== "production",
  missingKeyHandler: (lngs: readonly string[], ns: string, key: string) => {
    console.warn(`[i18n] missing translation for "${ns}:${key}" (${lngs.join(", ")})`);
  },
});

/** For use outside React. */
export function translateMessage(
  language: Language,
  key: MessageKey,
  values?: Record<string, string | number>,
): string {
  return i18nInstance.getFixedT(language)(key, values);
}

interface LocaleContextValue {
  language: Language;
  setLanguage: (language: Language) => void;
  t: Translate;
}
const LocaleContext = createContext<LocaleContextValue | null>(null);

declare global {
  interface Window {
    __hackosInitialLanguage?: Language;
  }
}

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const me = useMe();
  // The venue TV (H41) must not follow the language of whoever's session cookie it has.
  const isKiosk = usePathname() === "/tv";
  // First client render must match the Spanish SSR shell (H7); the stored language
  // applies in a layout effect before paint.
  const bootLanguage = useRef<Language | null>(null);

  const [language, setLanguage] = useState<Language>("es");

  useLayoutEffect(() => {
    const initialLanguage =
      typeof window !== "undefined" && isLanguage(window.__hackosInitialLanguage)
        ? window.__hackosInitialLanguage
        : "es";
    bootLanguage.current = initialLanguage;
    setLanguage((currentLanguage) =>
      currentLanguage === initialLanguage ? currentLanguage : initialLanguage,
    );
  }, []);

  useLayoutEffect(() => {
    document.documentElement.lang = language;
    if (bootLanguage.current === language) document.documentElement.dataset.localeReady = "true";
  }, [language]);

  useEffect(() => {
    if (isKiosk) return;
    if (isLanguage(me?.language)) setLanguage(me.language);
  }, [me?.language, isKiosk]);
  // In a layout effect, so a page the server renders again already finds the new cookie. The Spanish
  // shell that hydrates first is not a choice and is never stored.
  useLayoutEffect(() => {
    if (document.documentElement.dataset.localeReady !== "true") return;
    try {
      window.localStorage.setItem(LANGUAGE_PREFERENCE_KEY, language);
    } catch {
      // Storage can be blocked in private mode; the cookie still persists the choice.
    }
    // biome-ignore lint/suspicious/noDocumentCookie: the server needs this preference for matching SSR.
    document.cookie = `${LANGUAGE_PREFERENCE_KEY}=${language}; Path=/; Max-Age=${LANGUAGE_COOKIE_MAX_AGE}; SameSite=Lax`;
  }, [language]);
  const value = useMemo<LocaleContextValue>(
    () => ({
      language,
      setLanguage,
      t: (key, values) => translateMessage(language, key, values),
    }),
    [language],
  );
  return createElement(LocaleContext.Provider, { value }, children);
}

export function useLocale(): LocaleContextValue {
  const context = useContext(LocaleContext);
  if (!context) throw new Error("useLocale must be used within LocaleProvider");
  return context;
}

export function pickText(text: I18nText | null | undefined, lang: Language = "es"): string {
  if (!text) return "";
  return text[lang] || LANGS.map((l) => text[l]).find(Boolean) || "";
}
