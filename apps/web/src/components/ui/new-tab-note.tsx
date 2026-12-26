"use client";

import { useLocale } from "@/lib/i18n";

/** H55: last child of a link with `target="_blank"`. `LinkButton newTab` already says it. */
export function NewTabNote() {
  const { t } = useLocale();
  return <span className="sr-only"> {t("opensInNewTab")}</span>;
}
