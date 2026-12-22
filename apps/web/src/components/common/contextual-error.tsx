import { WarningCircleIcon } from "@phosphor-icons/react/dist/ssr/WarningCircle";
import { XIcon } from "@phosphor-icons/react/dist/ssr/X";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function ContextualError({
  title,
  message,
  onRetry,
  retrying = false,
  onDismiss,
  className,
  "data-testid": testId,
}: {
  /** Already localized. Names what failed when the message alone does not. */
  title?: string;
  /** Already localized. */
  message: React.ReactNode;
  /** Omit for non-retriable failures. */
  onRetry?: () => void;
  retrying?: boolean;
  onDismiss?: () => void;
  className?: string;
  "data-testid"?: string;
}) {
  const { t } = useLocale();

  return (
    <Alert
      variant="destructive"
      data-testid={testId}
      className={cn(onDismiss && "pr-12", className)}
    >
      <WarningCircleIcon aria-hidden="true" />
      {title && <AlertTitle>{title}</AlertTitle>}
      <AlertDescription className="min-w-0 gap-3">
        <p className="text-pretty">{message}</p>
        {onRetry && (
          <Button type="button" variant="outline" onClick={onRetry} loading={retrying}>
            {t("retry")}
          </Button>
        )}
      </AlertDescription>
      {onDismiss && (
        <IconButton
          variant="ghost"
          size="icon-xs"
          label={t("dismiss")}
          onClick={onDismiss}
          className="absolute top-2 right-2"
        >
          <XIcon aria-hidden="true" />
        </IconButton>
      )}
    </Alert>
  );
}
