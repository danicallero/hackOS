import { RetryButton, type RetryProps } from "@/components/common/retry-button";
import { Alert } from "@/components/ui/alert";
import { useLocale } from "@/lib/i18n";

/** H72: floats over the viewport so a background failure never moves the page. */
export function StaleDataNotice({
  onRetry,
  retrying,
}: RetryProps & Required<Pick<RetryProps, "onRetry">>) {
  const { t } = useLocale();
  return (
    <Alert
      variant="warning"
      role="status"
      className="bg-popover z-overlay shadow-floating fixed bottom-[max(1rem,var(--cookie-notice-inset,0px))] left-4 w-auto max-w-[calc(100vw-2rem)] border sm:max-w-md"
      action={<RetryButton inMessage onRetry={onRetry} retrying={retrying} />}
    >
      {t("staleDataNotice")}
    </Alert>
  );
}
