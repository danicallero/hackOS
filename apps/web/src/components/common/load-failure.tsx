"use client";

import { EmptyState } from "@/components/common/empty-state";
import { RetryButton, type RetryProps } from "@/components/common/retry-button";
import { useFailureArt } from "@/hooks/use-failure-art";
import { apiErrorText, canRetry } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * A region whose content could not load, in place of that content. A failure beside content that is
 * still shown is a `ContextualError`.
 */
export function LoadFailure<E = unknown>({
  title,
  error,
  onRetry,
  retrying,
  className,
}: RetryProps<E> & {
  /** What could not load, already localized. */
  title: string;
  className?: string;
}) {
  const { t } = useLocale();
  const art = useFailureArt("unplugged");
  const reason = typeof error === "string" ? error : apiErrorText(error, t, title);
  return (
    <div role="alert" className={cn("flex w-full min-w-0 items-center", className)}>
      <EmptyState
        inline
        art={art}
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
