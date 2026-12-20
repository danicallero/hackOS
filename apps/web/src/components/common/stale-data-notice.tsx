import { WarningIcon } from "@phosphor-icons/react/dist/ssr/Warning";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";

/** Non-blocking marker that the data shown is older than the last failed refresh. */
export function StaleDataNotice({ onRetry }: { onRetry: () => void }) {
  const { t } = useLocale();
  return (
    <Alert variant="warning" role="status">
      <WarningIcon aria-hidden="true" />
      <AlertDescription className="min-w-0 grid-cols-[1fr_auto] items-center gap-3 text-foreground">
        <p className="text-pretty">{t("staleDataNotice")}</p>
        <Button type="button" variant="ghost" onClick={onRetry}>
          {t("retry")}
        </Button>
      </AlertDescription>
    </Alert>
  );
}
