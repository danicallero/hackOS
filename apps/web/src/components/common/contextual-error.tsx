import { WarningCircleIcon } from "@phosphor-icons/react/dist/ssr/WarningCircle";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { canRetry, type RetryProps } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";

export function ContextualError<E = unknown>({
  message,
  error,
  onRetry,
  retrying = false,
  className,
}: {
  /** Already localized. */
  message: string;
  retrying?: boolean;
  className?: string;
} & RetryProps<E>) {
  const { t } = useLocale();

  return (
    <Alert variant="destructive" className={className}>
      <WarningCircleIcon aria-hidden="true" />
      <AlertDescription className="min-w-0 gap-3">
        <p className="text-pretty">{message}</p>
        {onRetry && canRetry(error) && (
          <Button type="button" variant="outline" onClick={onRetry} loading={retrying}>
            {t("retry")}
          </Button>
        )}
      </AlertDescription>
    </Alert>
  );
}
