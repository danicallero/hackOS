"use client";

import { ContextualError } from "@/components/common/contextual-error";
import { Skeleton } from "@/components/ui/skeleton";
import { apiErrorText } from "@/lib/api-error-text";
import { type MessageKey, useLocale } from "@/lib/i18n";

export function SettingsLoadState({
  error,
  errorKey,
  onRetry,
}: {
  error: unknown;
  errorKey: MessageKey;
  onRetry: () => void;
}) {
  const { t } = useLocale();
  if (error) {
    return <ContextualError message={apiErrorText(error, t, t(errorKey))} onRetry={onRetry} />;
  }
  return (
    <div role="status" aria-busy="true" aria-label={t("loading")}>
      <Skeleton className="h-26 w-full" />
    </div>
  );
}
