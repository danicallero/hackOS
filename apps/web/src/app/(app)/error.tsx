"use client";

import { useEffect } from "react";
import { PageState } from "@/components/common/page-state";
import { useLocale } from "@/lib/i18n";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useLocale();
  useEffect(() => {
    // The recovery UI never shows implementation details.
    console.error(error);
  }, [error]);
  return (
    <PageState
      title={t("pageCouldNotLoad")}
      description={t("pageCouldNotLoadDescription")}
      error={error}
      onRetry={reset}
      retrying={false}
    />
  );
}
