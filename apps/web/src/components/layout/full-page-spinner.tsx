"use client";

import { Spinner } from "@/components/ui/spinner";
import { useLocale } from "@/lib/i18n";

export function FullPageSpinner() {
  const { t } = useLocale();
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <Spinner className="size-6" label={t("loading")} />
    </div>
  );
}
