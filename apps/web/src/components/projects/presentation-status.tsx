"use client";

import { resolveMirroredText } from "@hackos/shared/localized-text";
import type { I18nText } from "@hackos/shared/questions";
import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import { QueueStatusBadge } from "@/components/common/queue-status-badge";
import { useLocale } from "@/lib/i18n";

/** H38: a project's place in one queue, for staff and judges. The team reads `MyQueue`. */
export function PresentationStatus({
  status,
  position,
  assignedRoomName,
  assignedRoomNameI18n,
}: {
  status: string | null;
  position: number | null;
  assignedRoomName?: string | null;
  assignedRoomNameI18n?: I18nText | null;
}) {
  const { t, language } = useLocale();
  if (!status) return null;
  const room = resolveMirroredText(assignedRoomName, assignedRoomNameI18n, language);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
      <QueueStatusBadge status={status} />
      {status === "waiting" && position != null && (
        <span className="tabular-nums">{t("queuePosition", { position })}</span>
      )}
      {room && status !== "completed" && (
        <span className="inline-flex min-w-0 items-center gap-1">
          <MapPinIcon aria-hidden="true" className="size-4 shrink-0" />
          <span className="wrap-anywhere">{room}</span>
        </span>
      )}
    </div>
  );
}
