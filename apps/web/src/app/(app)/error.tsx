"use client";

import { useEffect } from "react";
import { PageState } from "@/components/common/page-state";
import { useLocale } from "@/lib/i18n";

/** A route that throws inside the app keeps the shell, so the person can still navigate away. */
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useLocale();
  useEffect(() => {
    // Diagnostics stay in the console; the recovery UI never shows implementation details.
    console.error(error);
  }, [error]);
  return (
    <PageState
      title={t("pageCouldNotLoad")}
      description={t("pageCouldNotLoadDescription")}
      onRetry={reset}
    />
  );
}
