"use client";

import { StatusBadge } from "@/components/common/status-badge";
import { useLocale } from "@/lib/i18n";

/** H29, H35 */
export function RoomStatus({ status }: { status: string }) {
  const { t } = useLocale();
  return (
    <StatusBadge tone={status === "active" ? "success" : "warning"}>
      {status === "active" ? t("roomStatusActive") : t("roomStatusPaused")}
    </StatusBadge>
  );
}
