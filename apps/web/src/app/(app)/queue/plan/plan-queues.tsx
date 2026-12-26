"use client";

import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { type Column, DataTable, ROW_META } from "@/components/common/data-table";
import { MobileRow } from "@/components/common/mobile-row";
import { PlainButton } from "@/components/common/plain-button";
import type { RowAction } from "@/components/common/row-actions";
import { TableAddRow } from "@/components/common/table-add-row";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { PlanQueueView, PlanView, QueueField } from "./plan-model";
import { queueTimes, shortNumber } from "./plan-text";
import { TrialMark } from "./trial-mark";

/** H29, H39. docs/ui-standard.md §3: a row opens its panel, nothing is edited in it. */

const CHANGED: Record<QueueField, Parameters<ReturnType<typeof useLocale>["t"]>[0]> = {
  teams: "judgingPlanWasTeams",
  doorPlaces: "judgingPlanWasDoor",
  presentationMinutes: "judgingPlanWasPresentation",
  preparationMinutes: "judgingPlanWasPreparation",
};

/** Which figures of the row are not the event's. */
function useOrigin() {
  const { t, language } = useLocale();
  return (queue: PlanQueueView): string | null => {
    const changed = (Object.keys(CHANGED) as QueueField[]).flatMap((field) => {
      const value = queue.real[field];
      return value === undefined ? [] : t(CHANGED[field], { value: shortNumber(value, language) });
    });
    if (changed.length > 0) return t("judgingPlanInTheEvent", { value: changed.join(", ") });
    return queue.observed ? t("judgingPlanObserved") : null;
  };
}

export function PlanQueues({
  view,
  time,
  onOpen,
  onAdd,
  onRemove,
}: {
  view: PlanView;
  time: (minutes: number) => string;
  onOpen: (queueId: number) => void;
  onAdd: () => void;
  onRemove: (queueId: number) => void;
}) {
  const { t, language } = useLocale();
  const originOf = useOrigin();
  const plannedOf = (queue: PlanQueueView) => view.plan.queues.get(queue.id);
  const roomsText = (queue: PlanQueueView) => {
    const needed = plannedOf(queue)?.roomsNeeded ?? null;
    return needed === null || needed <= queue.rooms.length
      ? String(queue.rooms.length)
      : t("judgingPlanRoomsOf", { rooms: queue.rooms.length, needed });
  };
  const endText = (queue: PlanQueueView) => {
    const end = plannedOf(queue)?.finishesIn ?? null;
    return end === null ? t("judgingPlanNoRoomYet") : time(end);
  };
  const isShort = (queue: PlanQueueView) => {
    const planned = plannedOf(queue);
    return planned?.finishesIn === null || planned?.fits === false;
  };
  const columns: Column<PlanQueueView>[] = [
    {
      id: "queue",
      header: t("judgingPlanQueueLabel"),
      className: "type-row-title",
      cell: (queue) => (
        <span className="flex min-w-0 flex-col">
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate">{queue.name}</span>
            {queue.trial && <TrialMark />}
          </span>
          {originOf(queue) && <span {...ROW_META}>{originOf(queue)}</span>}
        </span>
      ),
    },
    {
      id: "teams",
      header: t("judgingPlanTeamsLabel"),
      width: "w-24",
      align: "right",
      cell: (queue) => queue.teams,
    },
    {
      id: "rooms",
      header: t("judgingPlanRoomsLabel"),
      width: "w-28",
      align: "right",
      cell: (queue) => (
        <span className={cn(isShort(queue) && "text-warning")}>{roomsText(queue)}</span>
      ),
    },
    {
      id: "door",
      header: t("judgingPlanDoorLabel"),
      width: "w-32",
      align: "right",
      cell: (queue) => queue.doorPlaces,
    },
    {
      id: "times",
      header: t("judgingPlanTurnLabel"),
      width: "w-32",
      align: "right",
      cell: (queue) => queueTimes(queue, t, language),
    },
    {
      id: "end",
      header: t("judgingPlanEndLabel"),
      width: "w-28",
      align: "right",
      cell: (queue) => (
        <span className={cn(isShort(queue) && "text-warning")}>{endText(queue)}</span>
      ),
    },
  ];
  const actions = (queue: PlanQueueView): RowAction[] =>
    queue.trial
      ? [
          {
            id: "remove",
            label: t("judgingPlanRemoveQueue"),
            icon: <TrashIcon aria-hidden="true" />,
            destructive: true,
            onSelect: () => onRemove(queue.id),
          },
        ]
      : [];
  return (
    <DataTable
      label={t("judgingPlanQueues")}
      columns={columns}
      data={view.queues}
      getRowId={(queue) => String(queue.id)}
      rowName={(queue) => queue.name}
      onRowClick={(queue) => onOpen(queue.id)}
      rowActions={actions}
      empty={{ title: t("judgingPlanEmpty"), art: "list" }}
      appendRow={
        <TableAddRow
          label={t("judgingPlanAddQueue")}
          colSpan={columns.length + 1}
          onClick={onAdd}
        />
      }
      renderMobileRow={(queue) => (
        <MobileRow
          title={
            <PlainButton type="button" className="text-left" onClick={() => onOpen(queue.id)}>
              {queue.name}
            </PlainButton>
          }
          name={queue.name}
          actions={actions(queue)}
        >
          {queue.trial && <TrialMark />}
          <span>{t("judgingPlanTeams", { count: queue.teams })}</span>
          <span>{t("judgingPlanRooms", { count: queue.rooms.length })}</span>
          <span>{queueTimes(queue, t, language)}</span>
          <span className={cn(isShort(queue) && "text-warning")}>
            {plannedOf(queue)?.finishesIn === null
              ? t("judgingPlanNoRoomYet")
              : t("judgingPlanUntil", { time: endText(queue) })}
          </span>
          {originOf(queue) && <span className="basis-full">{originOf(queue)}</span>}
        </MobileRow>
      )}
    />
  );
}
