import { StatusBadge } from "@/components/common/status-badge";
import { useLocale } from "@/lib/i18n";

/** H36, H46: drafts use info so the state reads the same on editing and correction surfaces. */
export function ReviewStatusBadge({
  status,
  score,
}: {
  status: "draft" | "submitted" | null;
  score?: number | null;
}) {
  const { t } = useLocale();

  if (status === "submitted") {
    return (
      <StatusBadge tone="success">
        {score !== null && score !== undefined
          ? t("challengeReviewSubmittedWithNota", { nota: score })
          : t("challengeReviewSubmitted")}
      </StatusBadge>
    );
  }
  if (status === "draft") {
    return <StatusBadge tone="info">{t("challengeReviewDraft")}</StatusBadge>;
  }
  return <StatusBadge tone="neutral">{t("challengeReviewNotStarted")}</StatusBadge>;
}
