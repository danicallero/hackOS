import { RetryButton } from "@/components/common/retry-button";
import { Alert } from "@/components/ui/alert";
import { canRetry } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";

/** H72: floats over the viewport so a background failure never moves the page. */
export function StaleDataNotice({
  error,
  onRetry,
  retrying,
}: {
  /** Why the refresh failed. */
  error: unknown;
} & (
  | { onRetry: () => Promise<unknown>; retrying?: boolean }
  | { onRetry: () => unknown; retrying: boolean }
)) {
  const { t } = useLocale();
  return (
    <Alert
      variant="warning"
      role="status"
      className="bg-popover z-overlay shadow-floating fixed bottom-[max(1rem,var(--cookie-notice-inset,0px))] left-4 w-auto max-w-[calc(100vw-2rem)] border sm:max-w-md"
      action={canRetry(error) && <RetryButton inMessage onRetry={onRetry} retrying={retrying} />}
    >
      {t("staleDataNotice")}
    </Alert>
  );
}
