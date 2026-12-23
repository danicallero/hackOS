"use client";

import { EmptyState } from "@/components/common/empty-state";
import { RetryButton, type RetryProps } from "@/components/common/retry-button";
import { apiErrorText, canRetry } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * A region whose content could not load, in place of that content. A failure beside content that is
 * still shown is a `ContextualError`.
 */
export function LoadFailure({
  title,
  error,
  onRetry,
  retrying,
  className,
}: RetryProps & {
  /** What could not load, already localized. */
  title: string;
  /** The caught error or its localized reason. An error also hides Retry when it cannot help (R038). */
  error?: unknown;
  className?: string;
}) {
  const { t } = useLocale();
  const reason = typeof error === "string" ? error : apiErrorText(error, t, title);
  return (
    <div role="alert" className={cn("flex w-full min-w-0 items-center", className)}>
      <EmptyState
        inline
        art="warning"
        title={title}
        description={reason === title ? undefined : reason}
        action={
          onRetry && canRetry(error) ? (
            <RetryButton onRetry={onRetry} retrying={retrying} />
          ) : undefined
        }
      />
    </div>
  );
}
