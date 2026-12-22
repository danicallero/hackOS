import { StatusBadge } from "@/components/common/status-badge";
import { StatusDot } from "@/components/common/status-dot";
import { type Translate, useLocale } from "@/lib/i18n";
import type { QueueStatus } from "@/lib/queue";
import type { Tone } from "@/lib/tones";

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

export function useQueueStage(status: QueueStatus | string): { label: string; tone: Tone } {
  const { t } = useLocale();
  return buildConfig(t)[status as QueueStatus] ?? { label: status, tone: "neutral" };
}

export function QueueStatusBadge({
  status,
  className,
}: {
  /** An unrecognized or legacy value renders as itself in a neutral badge. */
  status: QueueStatus | string;
  className?: string;
}) {
  const stage = useQueueStage(status);
  return (
    <StatusBadge tone={stage.tone} className={className}>
      {stage.label}
    </StatusBadge>
  );
}

export function QueueStatusDot({
  status,
  label,
  tone,
  className,
}: {
  status?: QueueStatus | string;
  label?: string;
  tone?: Tone;
  className?: string;
}) {
  const stage = useQueueStage(status ?? "");
  return (
    <StatusDot tone={tone ?? stage.tone} className={className}>
      {label ?? stage.label}
    </StatusDot>
  );
}
