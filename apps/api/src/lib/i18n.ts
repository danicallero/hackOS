import type { Language } from "@hackos/shared/locale";
import enCommon from "@hackos/shared/locales/en/common.json" with { type: "json" };
import en from "@hackos/shared/locales/en/email.json" with { type: "json" };
import esCommon from "@hackos/shared/locales/es/common.json" with { type: "json" };
import es from "@hackos/shared/locales/es/email.json" with { type: "json" };
import glCommon from "@hackos/shared/locales/gl/common.json" with { type: "json" };
import gl from "@hackos/shared/locales/gl/email.json" with { type: "json" };
import i18next, { type i18n as I18nInstance } from "i18next";

/**
 * Standalone i18next instance for email/push rendering (H7, H52). No React
 * binding — this runs in the notification dispatcher/worker, not a browser.
 * `escapeValue: false` because HTML-escaping happens downstream, once, on
 * the fully-interpolated string (see templates.ts renderBodyHtml/
 * brandWrapHtml) — escaping here too would double-escape entities.
 */
export const emailI18n: I18nInstance = i18next.createInstance();

let initialized = false;

export function ensureEmailI18nInitialized(): I18nInstance {
  if (!initialized) {
    emailI18n.init({
      lng: "en",
      fallbackLng: "en",
      ns: ["email", "common"],
      defaultNS: "email",
      resources: {
        en: { email: en, common: enCommon },
        es: { email: es, common: esCommon },
        gl: { email: gl, common: glCommon },
      },
      interpolation: { escapeValue: false, prefix: "{{", suffix: "}}" },
      returnNull: false,
    });
    initialized = true;
  }
  return emailI18n;
}

export function emailTemplateExists(key: string, language: Language): boolean {
  ensureEmailI18nInitialized();
  return emailI18n.exists(key, { lng: language });
}

export function translateEmail(
  key: string,
  language: Language,
  vars: Record<string, unknown>,
): string {
  ensureEmailI18nInitialized();
  return emailI18n.getFixedT(language, "email")(key, vars);
}

/** What the web says for the same error code, or nothing when the code has no copy. */
export function translateErrorCode(code: string, language: Language): string {
  ensureEmailI18nInitialized();
  return emailI18n.getFixedT(language, "common")(`apiError_${code}`, { defaultValue: "" });
}

/** The texts that the web and the app share, whose variables are `{name}`. */
export const translateCommon = (language: Language) => {
  ensureEmailI18nInitialized();
  const read = emailI18n.getFixedT(language, "common");
  return (key: string, vars: Record<string, string> = {}): string =>
    read(key).replace(/\{(\w+)\}/g, (whole, name: string) => vars[name] ?? whole);
};
