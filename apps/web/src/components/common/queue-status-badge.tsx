import { StatusBadge } from "@/components/common/status-badge";
import { type Translate, useLocale } from "@/lib/i18n";
import type { QueueStatus } from "@/lib/queue";
import type { Tone } from "@/lib/tones";
import { cn } from "@/lib/utils";

/** A stage means the same colour on panel, TV and participant view. */
function buildConfig(t: Translate): Record<QueueStatus, { label: string; tone: Tone }> {
  return {
    waiting: { label: t("queueStatusWaiting"), tone: "neutral" },
    called: { label: t("queueStatusCalled"), tone: "warning" },
    in_room: { label: t("queueStatusInRoom"), tone: "info" },
    presenting: { label: t("queueStatusPresenting"), tone: "brand" },
    completed: { label: t("queueStatusCompleted"), tone: "success" },
    disqualified: { label: t("queueStatusDisqualified"), tone: "danger" },
  };
}

/** H29: the other stages are the expected course of a turn. */
export const isQueueStatusException = (status: string) =>
  status === "called" || status === "disqualified";

export function QueueStatusBadge({
  status,
  className,
}: {
  /** An unrecognized or legacy value renders as itself. */
  status: QueueStatus | string;
  className?: string;
}) {
  const { t } = useLocale();
  const stage = buildConfig(t)[status as QueueStatus] ?? { label: status, tone: "neutral" };
  if (!isQueueStatusException(status))
    return <span className={cn("text-sm", className)}>{stage.label}</span>;
  return (
    <StatusBadge tone={stage.tone} className={className}>
      {stage.label}
    </StatusBadge>
  );
}
