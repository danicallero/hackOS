import { alert, chooseAction } from "@/lib/alert";
import { ApiError } from "@/lib/api";
import { apiErrorReason } from "@/lib/api-error-reason";
import { apiMutation } from "@/lib/api-mutation";
import type { MessageKey } from "@/lib/i18n";
import type { PopoverAnchor } from "@/lib/popover-anchor";
import { showFailure } from "@/lib/show-failure";

export type ReportReason = "inappropriate" | "harassment" | "spam" | "other";
export type ReportTarget = { projectId: number } | { userId: number };

const REASON_LABELS: Record<ReportReason, MessageKey> = {
  inappropriate: "reportReasonInappropriate",
  harassment: "reportReasonHarassment",
  spam: "reportReasonSpam",
  other: "reportReasonOther",
};

const REASONS: ReportReason[] = ["inappropriate", "harassment", "spam", "other"];

type Translate = (key: MessageKey) => string;

/**
 * H18: asks for a reason in a native sheet, files the report and confirms.
 * The open-report limit has dedicated feedback.
 */
export function reportContent(target: ReportTarget, t: Translate, anchor: PopoverAnchor): void {
  const send = async (reason: ReportReason) => {
    try {
      await apiMutation("/api/reports", { ...target, reason });
      alert(t("reportSent"), t("reportSentBody"));
    } catch (cause) {
      const limited =
        apiErrorReason(cause) === "open_report_limit" ||
        (cause instanceof ApiError && cause.status === 429);
      showFailure(cause, t(limited ? "reportTooMany" : "reportFailed"), () => void send(reason));
    }
  };
  chooseAction(
    t("reportTitle"),
    REASONS.map((reason) => ({
      text: t(REASON_LABELS[reason]),
      onPress: () => void send(reason),
    })),
    t("cancel"),
    anchor,
  );
}
