"use client";

import { PageState } from "@/components/common/page-state";
import { useLocale } from "@/lib/i18n";

/** A missing record inside the app keeps the shell; the illustrated 404 is for unknown URLs. */
export default function AppNotFound() {
  const { t } = useLocale();
  return (
    <PageState art="lost" title={t("pageNotFound")} description={t("pageNotFoundDescription")} />
  );
}
