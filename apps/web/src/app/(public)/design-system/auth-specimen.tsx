"use client";

import { useLocale } from "@/lib/i18n";

/** AuthFrame owns the window: its `main`, `h1` and page title can only be shown in a frame. */
export function AuthSpecimen() {
  const { t } = useLocale();
  return (
    <iframe
      src="/verify"
      title={t("designSystemSampleAuthPage")}
      className="block h-160 w-full rounded-surface border"
    />
  );
}
