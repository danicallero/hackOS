"use client";

import { StatusBadge } from "@/components/common/status-badge";
import { isScheduled, type Visibility, visibilityTone } from "@/lib/challenges";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";

/**
 * Visible / hidden badge. With `availableFrom`, a hidden item whose reveal is
 * still ahead reads "scheduled" instead of "hidden" (H45, H48).
 */
export function VisibilityBadge({
  visibility,
  availableFrom,
  hiddenLabel,
}: {
  visibility: Visibility;
  availableFrom?: string | null;
  /** Says why it is hidden to a reader who cannot publish it (H45). */
  hiddenLabel?: string;
}) {
  const { t } = useLocale();
  if (visibility === "hidden" && isScheduled(availableFrom ?? null)) {
    return <StatusBadge tone="warning">{t("dataStatusScheduled")}</StatusBadge>;
  }
  return (
    <StatusBadge tone={visibilityTone(visibility)}>
      {visibility === "visible" ? t("visibleLabel") : (hiddenLabel ?? t("hiddenOption"))}
    </StatusBadge>
  );
}

/** Publication table cell: the badge, plus the date while the reveal is still ahead. */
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
