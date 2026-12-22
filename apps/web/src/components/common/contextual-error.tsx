import { WarningCircleIcon } from "@phosphor-icons/react/dist/ssr/WarningCircle";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";

export function ContextualError({
  message,
  onRetry,
  retrying = false,
  className,
}: {
  /** Already localized. */
  message: string;
  /** Omit for non-retriable failures. */
  onRetry?: () => void;
  retrying?: boolean;
  className?: string;
}) {
  const { t } = useLocale();

  return (
    <Alert variant="destructive" className={className}>
      <WarningCircleIcon aria-hidden="true" />
      <AlertDescription className="min-w-0 gap-3">
        <p className="text-pretty">{message}</p>
        {onRetry && (
          <Button type="button" variant="outline" onClick={onRetry} loading={retrying}>
            {t("retry")}
          </Button>
        )}
      </AlertDescription>
    </Alert>
  );
}
