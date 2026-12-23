"use client";

import { PauseCircleIcon } from "@phosphor-icons/react/dist/csr/PauseCircle";
import { StatusBadge } from "@/components/common/status-badge";
import { useLocale } from "@/lib/i18n";

/** H29, H35: rooms start paused and staff pause them on purpose, so it is not a warning. */
export function RoomStatus({ status }: { status: string }) {
  const { t } = useLocale();
  if (status === "active") return <StatusBadge tone="success">{t("roomStatusActive")}</StatusBadge>;
  return (
    <StatusBadge icon={<PauseCircleIcon aria-hidden="true" weight="fill" />}>
      {t("roomStatusPaused")}
    </StatusBadge>
  );
}
