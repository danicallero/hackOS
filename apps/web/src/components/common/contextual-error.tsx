import { RetryButton, type RetryProps } from "@/components/common/retry-button";
import { Alert } from "@/components/ui/alert";
import { canRetry } from "@/lib/api-error-text";

export function ContextualError<E = unknown>({
  title,
  message,
  error,
  onRetry,
  retrying,
  onDismiss,
  className,
  "data-testid": testId,
}: RetryProps<E> & {
  /** Already localized. Names what failed when the message alone does not. */
  title?: string;
  /** Already localized. */
  message: React.ReactNode;
  onDismiss?: () => void;
  className?: string;
  "data-testid"?: string;
}) {
  return (
    <Alert
      variant="destructive"
      title={title === message ? undefined : title}
      data-testid={testId}
      className={className}
      onDismiss={onDismiss}
      action={
        onRetry && canRetry(error) ? (
          <RetryButton inMessage onRetry={onRetry} retrying={retrying} />
        ) : undefined
      }
    >
      {message}
    </Alert>
  );
}
