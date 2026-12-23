import { RetryButton, type RetryProps } from "@/components/common/retry-button";
import { Alert } from "@/components/ui/alert";

export function ContextualError({
  title,
  message,
  onRetry,
  retrying,
  onDismiss,
  className,
  "data-testid": testId,
}: RetryProps & {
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
      title={title}
      data-testid={testId}
      className={className}
      onDismiss={onDismiss}
      action={onRetry && <RetryButton inMessage onRetry={onRetry} retrying={retrying} />}
    >
      {message}
    </Alert>
  );
}
