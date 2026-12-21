"use client";

import { useEffect } from "react";
import { PageState } from "@/components/common/page-state";
import { Button } from "@/components/ui/button";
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
      action={
        <Button type="button" variant="outline" onClick={reset}>
          {t("retry")}
        </Button>
      }
    />
  );
}
