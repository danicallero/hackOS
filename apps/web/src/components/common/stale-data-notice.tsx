import { WarningIcon } from "@phosphor-icons/react/dist/ssr/Warning";
import { Button } from "@/components/ui/button";
import { canRetry } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";

/**
 * H72: floats over the viewport so a background failure never moves the page; `inline` is for
 * documentation demos.
 */
export function StaleDataNotice({
  error,
  onRetry,
  inline,
}: {
  /** Why the refresh failed. */
  error: unknown;
  onRetry: () => void;
  inline?: boolean;
}) {
  const { t } = useLocale();
  return (
    <div
      role="status"
      className={
        inline
          ? "text-warning flex items-center gap-2 px-1 text-sm"
          : "text-warning bg-card z-overlay rounded-surface shadow-overlay fixed bottom-[max(1rem,var(--cookie-notice-inset,0px))] left-4 flex max-w-[calc(100vw-2rem)] items-center gap-2 border py-1 pr-1 pl-3 text-sm sm:max-w-md"
      }
    >
      <WarningIcon className="size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1 text-pretty text-foreground">{t("staleDataNotice")}</span>
      {canRetry(error) && (
        <Button type="button" variant="ghost" onClick={onRetry}>
          {t("retry")}
        </Button>
      )}
    </div>
  );
}
