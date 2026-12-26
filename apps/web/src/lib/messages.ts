import type { Language } from "@hackos/shared/locale";
import commonEn from "@hackos/shared/locales/en/common.json";
import webEn from "@hackos/shared/locales/en/web.json";
import commonEs from "@hackos/shared/locales/es/common.json";
import webEs from "@hackos/shared/locales/es/web.json";
import commonGl from "@hackos/shared/locales/gl/common.json";
import webGl from "@hackos/shared/locales/gl/web.json";

/** Every web text by language, for server code that cannot use the client i18n module. */
export const MESSAGES = {
  en: { ...commonEn, ...webEn },
  es: { ...commonEs, ...webEs },
  gl: { ...commonGl, ...webGl },
} satisfies Record<Language, Record<string, string>>;
