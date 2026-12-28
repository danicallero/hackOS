"use client";

import { EyeSlashIcon } from "@phosphor-icons/react/dist/csr/EyeSlash";
import { StatusBadge } from "@/components/common/status-badge";
import { isScheduled, type Visibility, visibilityTone } from "@/lib/challenges";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";

/** H45, H48 */
export function VisibilityBadge({
  visibility,
  availableFrom,
}: {
  visibility: Visibility;
  availableFrom?: string | null;
}) {
  const { t } = useLocale();
  if (visibility === "hidden" && isScheduled(availableFrom ?? null)) {
    return <StatusBadge tone="warning">{t("dataStatusScheduled")}</StatusBadge>;
  }
  if (visibility === "visible") return <span className="text-sm">{t("visibleLabel")}</span>;
  return (
    <StatusBadge tone={visibilityTone(visibility)} icon={<EyeSlashIcon aria-hidden="true" />}>
      {t("hiddenOption")}
    </StatusBadge>
  );
}

export function PublicationCell({
  visibility,
  availableFrom,
}: {
  visibility: Visibility;
  availableFrom: string | null;
}) {
  const { language } = useLocale();
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2">
      <VisibilityBadge visibility={visibility} availableFrom={availableFrom} />
      {visibility === "hidden" && availableFrom && isScheduled(availableFrom) && (
        <time dateTime={availableFrom} className="text-muted-foreground tabular-nums">
          {formatEventDate(availableFrom, language, "dayMonthTime")}
        </time>
      )}
    </span>
  );
}
