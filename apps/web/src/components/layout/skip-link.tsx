"use client";

import { useLocale } from "@/lib/i18n";

/** #1173 */
export const MAIN_CONTENT_ID = "main-content";

/** #1173 */
export function SkipLink() {
  const { t } = useLocale();
  return (
    <a
      href={`#${MAIN_CONTENT_ID}`}
      onClick={(event) => {
        const main = document.getElementById(MAIN_CONTENT_ID);
        if (!main) return;
        // Focus directly instead of following the fragment, so the URL stays
        // clean and focus lands even when the hash is already #main-content.
        event.preventDefault();
        main.focus();
      }}
      className="bg-background text-foreground sr-only rounded-control border type-label focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-overlay focus:px-3 focus:py-2"
    >
      {t("skipToContent")}
    </a>
  );
}
