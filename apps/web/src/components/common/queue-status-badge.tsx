import { StatusBadge } from "@/components/common/status-badge";
import { StatusDot } from "@/components/common/status-dot";
import { type Translate, useLocale } from "@/lib/i18n";
import type { QueueStatus } from "@/lib/queue";
import type { Tone } from "@/lib/tones";

/**
 * Queue stage pill (plan §5). Maps a queue_entries status to a stable
 * label + tone so the stage means the same color everywhere (panel, TV,
 * participant view). Unknown/legacy statuses fall back to neutral.
 */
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

/** Label and tone of a stage; an unrecognized value shows as itself, neutral. */
export function useQueueStage(status: QueueStatus | string): { label: string; tone: Tone } {
  const { t } = useLocale();
  return buildConfig(t)[status as QueueStatus] ?? { label: status, tone: "neutral" };
}

export function QueueStatusBadge({
  status,
  className,
}: {
  /** Accepts a raw string too, so an unrecognized/legacy value renders as
   *  itself in a neutral badge instead of throwing. */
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

/** Quiet stage marker for dense lists: the badge's tone as a dot beside its label, no pill. */
export function QueueStatusDot({
  status,
  label,
  tone,
  className,
}: {
  status?: QueueStatus | string;
  /** Overrides the stage label (for example "Now"). */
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
