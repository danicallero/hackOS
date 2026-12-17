import { ContextualError } from "@/components/common/contextual-error";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type MessageKey, useLocale } from "@/lib/i18n";

/** A list still loading, or why it did not; Retry only where trying again can help. */
export function PendingList({
  error,
  fallback,
  onRetry,
}: {
  error: unknown;
  fallback: MessageKey;
  onRetry: () => void;
}) {
  const { t } = useLocale();
  if (!error)
    return (
      <div className="space-y-2">
        {["head", "one", "two", "three", "four"].map((row) => (
          <Skeleton key={row} className="h-11 w-full" />
        ))}
      </div>
    );
  const transient = !(error instanceof ApiError) || error.status === 429 || error.status >= 500;
  return (
    <ContextualError
      message={apiErrorText(error, t, t(fallback))}
      onRetry={transient ? () => onRetry() : undefined}
    />
  );
}
