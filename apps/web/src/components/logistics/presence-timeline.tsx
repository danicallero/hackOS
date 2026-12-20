import { DoorOpenIcon } from "@phosphor-icons/react/dist/ssr/DoorOpen";
import { LifebuoyIcon } from "@phosphor-icons/react/dist/ssr/Lifebuoy";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/ssr/PencilSimple";
import { PulseIcon } from "@phosphor-icons/react/dist/ssr/Pulse";
import { TrashIcon } from "@phosphor-icons/react/dist/ssr/Trash";
import { WarningIcon } from "@phosphor-icons/react/dist/ssr/Warning";
import { type Column, DataTable } from "@/components/common/data-table";
import { EmptyState } from "@/components/common/empty-state";
import { MobileRow } from "@/components/common/mobile-row";
import type { RowAction } from "@/components/common/row-actions";
import { StatusBadge } from "@/components/common/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { eventDateFormat, formatDurationMinutes } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import type {
  PresenceConflict,
  PresenceTimelineData,
  PresenceTimelineSignal,
} from "@/lib/logistics";
import { durationMinutes, type PresenceTimelineRow, timelineRows } from "@/lib/presence-timeline";

export function PresenceTimeline({
  data,
  compact = false,
  canEdit = false,
  onEdit,
  onDelete,
  onAddExit,
  onDeleteSecondEntry,
}: {
  data: PresenceTimelineData;
  /** A narrow container (a modal pane) lists rows instead of the table. */
  compact?: boolean;
  canEdit?: boolean;
  onEdit?: (signal: PresenceTimelineSignal) => void;
  onDelete?: (signal: PresenceTimelineSignal) => void;
  onAddExit?: (conflict: PresenceConflict) => void;
  onDeleteSecondEntry?: (conflict: PresenceConflict) => void;
}) {
  const { language, t } = useLocale();
  const dateTime = eventDateFormat(language, "dayMonthTime");
  const format = (iso: string) => dateTime.format(new Date(iso));
  const rows = timelineRows(data.signals, data.windows);

  const title = ({ signal }: PresenceTimelineRow) => {
    if (signal.kind === "activity") return signal.activityName ?? t("activitySignal");
    if (signal.kind === "help") return t("helpDesk");
    return signal.kind === "in" ? t("entryOption") : t("exitOption");
  };
  const signalCell = (row: PresenceTimelineRow) => {
    const Icon =
      row.signal.kind === "activity"
        ? PulseIcon
        : row.signal.kind === "help"
          ? LifebuoyIcon
          : DoorOpenIcon;
    return (
      <span className="flex min-w-0 items-start gap-2">
        <Icon className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0">
          <span className="block font-medium wrap-break-word">{title(row)}</span>
          {row.signal.notes && (
            <span className="text-muted-foreground block text-xs wrap-break-word">
              {row.signal.notes}
            </span>
          )}
        </span>
      </span>
    );
  };
  const counts = ({ window }: PresenceTimelineRow) => {
    if (!window) return "—";
    if (window.conflict) return <StatusBadge tone="danger">{t("presenceNotCounted")}</StatusBadge>;
    if (window.status === "invalid")
      return <StatusBadge tone="warning">{t("presenceNotCounted")}</StatusBadge>;
    if (window.status === "provisional")
      return (
        <StatusBadge tone="neutral">
          {t("presenceProvisionalUntil", { time: format(window.deadline) })}
        </StatusBadge>
      );
    const minutes = window.securedUntil ? durationMinutes(window.start, window.securedUntil) : 0;
    return minutes > 0 ? formatDurationMinutes(minutes, t) : "—";
  };
  const recordedBy = ({ signal }: PresenceTimelineRow) => {
    if (!signal.recordedBy) return t("presenceSystem");
    const { name, surname, userId } = signal.recordedBy;
    return [name, surname].filter(Boolean).join(" ") || `#${userId}`;
  };
  // A help checkpoint belongs to the help desk (H66) and is not corrected here.
  const actions = (row: PresenceTimelineRow): RowAction[] =>
    canEdit && onEdit && onDelete && row.signal.source !== "help"
      ? [
          {
            id: "edit",
            label: `${t("edit")} ${title(row)}`,
            icon: <PencilSimpleIcon aria-hidden="true" />,
            onSelect: () => onEdit(row.signal),
          },
          {
            id: "delete",
            label: `${t("deleteAction")} ${title(row)}`,
            icon: <TrashIcon aria-hidden="true" />,
            onSelect: () => onDelete(row.signal),
            destructive: true,
          },
        ]
      : [];

  const columns: Column<PresenceTimelineRow>[] = [
    { id: "signal", header: t("columnSignal"), cell: signalCell },
    {
      id: "time",
      header: t("timeLabel"),
      className: "tabular-nums",
      cell: (row) => format(row.signal.occurredAt),
    },
    { id: "counts", header: t("columnCounts"), className: "tabular-nums", cell: counts },
    { id: "by", header: t("columnRecordedBy"), cell: recordedBy },
  ];
  const getRowId = ({ signal }: PresenceTimelineRow) => `${signal.source}-${signal.id}`;
  const mobileRow = (row: PresenceTimelineRow) => (
    <MobileRow title={signalCell(row)} name={title(row)} actions={actions(row)}>
      <span className="tabular-nums">{format(row.signal.occurredAt)}</span>
      {row.window && <span className="tabular-nums">{counts(row)}</span>}
      <span>{recordedBy(row)}</span>
    </MobileRow>
  );

  return (
    <div className="space-y-4">
      {data.conflicts.map((conflict) => (
        <Alert
          key={`${conflict.firstLogId}-${conflict.secondLogId}`}
          variant="destructive"
          aria-live="assertive"
        >
          <WarningIcon aria-hidden="true" />
          <AlertDescription className="min-w-0">
            <p className="text-destructive font-medium">{t("presenceConflictTitle")}</p>
            <p className="text-foreground text-pretty text-sm">
              {t("presenceConflictBody", {
                from: format(conflict.from),
                to: format(conflict.to),
              })}
            </p>
            {canEdit && onAddExit && onDeleteSecondEntry && (
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onAddExit(conflict)}
                >
                  {t("presenceAddExit")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onDeleteSecondEntry(conflict)}
                >
                  {t("presenceDeleteEntry", { time: format(conflict.to) })}
                </Button>
              </div>
            )}
          </AlertDescription>
        </Alert>
      ))}

      {rows.length === 0 ? (
        <EmptyState inline title={t("noPresenceWindows")} />
      ) : compact ? (
        <ul className="divide-y" aria-label={t("presenceTimeline")}>
          {rows.map((row) => (
            <li key={getRowId(row)}>{mobileRow(row)}</li>
          ))}
        </ul>
      ) : (
        <DataTable
          grid="presence-signals"
          columns={columns}
          data={rows}
          getRowId={getRowId}
          rowActions={canEdit ? actions : undefined}
          pageSize={25}
          renderMobileRow={mobileRow}
        />
      )}
    </div>
  );
}
