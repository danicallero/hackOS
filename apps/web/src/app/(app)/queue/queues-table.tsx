"use client";

import { MinusIcon } from "@phosphor-icons/react/dist/csr/Minus";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { StackIcon } from "@phosphor-icons/react/dist/csr/Stack";
import { type Column, DataTable, ROW_META } from "@/components/common/data-table";
import { MobileFacts, MobileLinkRow, MobileRow } from "@/components/common/mobile-row";
import { PartOfTotal } from "@/components/common/part-of-total";
import { PlainButton } from "@/components/common/plain-button";
import { type RowAction, RowActions } from "@/components/common/row-actions";
import { SkeletonInline } from "@/components/common/skeletons";
import { useConfiguredTimes } from "@/components/queue/queue-times";
import { IconButton } from "@/components/ui/icon-button";
import { useLocale } from "@/lib/i18n";
import type { QueueGroup } from "@/lib/queue";
import { cn } from "@/lib/utils";
import { PlanBar, PlanHours, type PlanScale } from "./plan/plan-bar";
import { PlanNumber } from "./plan/plan-number";
import { TrialMark } from "./plan/trial-mark";

/** H29, H46: the queues of the judging, one row each, the same for everybody who sees them. */

export interface QueueRow {
  id: number;
  name: string;
  /** A trial queue has none. */
  group?: QueueGroup;
  /** Undefined while the figure is the teams evaluated so far. */
  teams?: number;
  rooms: number;
  roomNames: string;
  /** What its rooms lack. It takes the place of their names. `late`: without it, it ends late. */
  lack?: { text: string; late: boolean };
  /** Minutes from the start; null without a room, undefined while it is worked out. */
  finish?: number | null;
}

export interface QueueTimeline {
  scale: PlanScale;
  origin: string | null;
  time: (minutes: number) => string;
}

export interface QueueEditing {
  teamsFixed: boolean;
  /** Rooms with a team stay in their queue. */
  fewestRooms: (queueId: number) => number;
  onOpen: (queueId: number) => void;
  onTeams: (queueId: number, teams: number) => void;
  onRooms: (queueId: number, count: number) => void;
}

const queueHref = ({ group }: QueueRow) => (group ? `/queue/queues/${group.id}` : null);

function secondLine({ name, group }: QueueRow) {
  if (!group) return <TrialMark />;
  const company = group.enterpriseName === name ? "" : group.enterpriseName;
  if (!group.shared) return company;
  const challenges = group.challenges.map((challenge) => challenge.title).join(", ");
  return company ? `${company} (${challenges})` : challenges;
}

function SharedQueueIcon() {
  const { t } = useLocale();
  return (
    <StackIcon
      className="text-muted-foreground size-4 shrink-0"
      aria-label={t("sharedQueueLabel")}
    />
  );
}

/** Only what needs attention has a colour. */
const tone = ({ lack }: QueueRow) => lack && (lack.late ? "text-destructive" : "text-warning");

function End({ row: { finish }, timeline }: { row: QueueRow; timeline: QueueTimeline }) {
  if (finish === undefined) return <SkeletonInline className="w-10" />;
  if (finish === null) return null;
  const { length } = timeline.scale;
  const late = length !== null && finish > length;
  return <span className={cn(late && "text-destructive")}>{timeline.time(finish)}</span>;
}

/** H40, H46: the figure of the judging desk. */
function Teams({ row: { group, teams } }: { row: QueueRow }) {
  const { t } = useLocale();
  if (teams !== undefined || !group) return <span className="tabular-nums">{teams ?? 0}</span>;
  const { evaluatedTeams: part, totalTeams: total } = group;
  return (
    <PartOfTotal part={part} total={total} label={t("judgingEvaluatedOf", { done: part, total })} />
  );
}

function TeamsField({ row, editing }: { row: QueueRow; editing: QueueEditing }) {
  const { t } = useLocale();
  if (row.teams === undefined || (editing.teamsFixed && row.group)) return <Teams row={row} />;
  return (
    <PlanNumber
      bare
      label={t("judgingPlanTeamsOf", { queue: row.name })}
      value={row.teams}
      max={2000}
      onChange={(teams) => editing.onTeams(row.id, teams)}
    />
  );
}

function RoomStepper({ row, editing }: { row: QueueRow; editing: QueueEditing }) {
  const { t } = useLocale();
  const { id, name: queue, rooms } = row;
  return (
    <span className="flex shrink-0">
      <IconButton
        variant="ghost"
        size="icon-xs"
        label={t("judgingPlanFewerRooms", { queue })}
        disabled={rooms <= editing.fewestRooms(id)}
        onClick={() => editing.onRooms(id, rooms - 1)}
      >
        <MinusIcon aria-hidden="true" />
      </IconButton>
      <IconButton
        variant="ghost"
        size="icon-xs"
        label={t("judgingPlanMoreRooms", { queue })}
        onClick={() => editing.onRooms(id, rooms + 1)}
      >
        <PlusIcon aria-hidden="true" />
      </IconButton>
    </span>
  );
}

export function QueuesTable({
  rows,
  actionsFor,
  timeline,
  editing,
}: {
  rows: QueueRow[];
  actionsFor: (queue: QueueGroup) => RowAction[];
  /** H39: when each queue ends, for whoever runs the judging. Without it, its configured times. */
  timeline?: QueueTimeline;
  /** While a plan is on. */
  editing?: QueueEditing;
}) {
  const { t } = useLocale();
  const configured = useConfiguredTimes();
  const rowActions = ({ group }: QueueRow) => (group ? actionsFor(group) : []);

  const columns: Column<QueueRow>[] = [
    {
      id: "queue",
      header: t("columnQueue"),
      cell: (row) => (
        <span data-queue-row={row.id} className="flex min-w-0 items-center gap-2">
          {row.group?.shared && <SharedQueueIcon />}
          <span className="min-w-0 flex-1">
            <span className="block truncate type-row-title">{row.name}</span>
            <span {...ROW_META}>{secondLine(row)}</span>
          </span>
        </span>
      ),
    },
    {
      id: "teams",
      header: t("queueTeams"),
      width: "w-24",
      align: "right",
      editable: editing !== undefined,
      cell: (row) => (editing ? <TeamsField row={row} editing={editing} /> : <Teams row={row} />),
    },
    {
      id: "rooms",
      header: t("rooms"),
      // Beside the hours it also says what the queue lacks.
      width: timeline ? "w-60" : "w-56",
      editable: editing !== undefined,
      cell: (row) => (
        <span className="flex min-w-0 items-center">
          <span className="w-7 shrink-0 tabular-nums">{row.rooms}</span>
          <span className={cn("min-w-0 flex-1 truncate type-meta", tone(row))}>
            {row.lack?.text ?? row.roomNames}
          </span>
          {editing && <RoomStepper row={row} editing={editing} />}
        </span>
      ),
    },
    ...(timeline
      ? [
          {
            id: "hours",
            header: <PlanHours {...timeline} />,
            width: "w-[32%]",
            // The line of the end goes through every row.
            className: "py-0",
            cell: (row: QueueRow) => (
              <PlanBar finish={row.finish ?? null} scale={timeline.scale} className="h-14" />
            ),
          },
          {
            id: "end",
            header: t("judgingPlanEndLabel"),
            width: "w-24",
            align: "right" as const,
            cell: (row: QueueRow) => <End row={row} timeline={timeline} />,
          },
        ]
      : (["presentation", "preparation"] as const).map(
          (time): Column<QueueRow> => ({
            id: time,
            header: t(`${time}Time`),
            width: "w-44",
            align: "right",
            cell: ({ group }) => group && configured(group).find(({ id }) => id === time)?.value,
          }),
        )),
  ];

  const mobileRow = (row: QueueRow) => {
    const { group, name } = row;
    const bar = timeline && (
      <PlanBar finish={row.finish ?? null} scale={timeline.scale} className="h-6" />
    );
    const end = timeline && row.finish !== null && (
      <span className="shrink-0 type-row-title tabular-nums">
        <span className="sr-only">{t("judgingPlanEndLabel")} </span>
        <End row={row} timeline={timeline} />
      </span>
    );
    const lack = row.lack && <span className={cn(tone(row))}>{row.lack.text}</span>;
    if (editing)
      return (
        <div data-queue-row={row.id}>
          <MobileRow
            name={name}
            title={
              <PlainButton
                type="button"
                className="touch-target text-left"
                onClick={() => editing.onOpen(row.id)}
              >
                {name}
              </PlainButton>
            }
            leading={group?.shared && <SharedQueueIcon />}
            control={end}
            actions={rowActions(row)}
          >
            {!group && <TrialMark />}
            <div className="w-full">{bar}</div>
            <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 whitespace-nowrap">
              <span className="flex items-center gap-2">
                <span aria-hidden="true">{t("queueTeams")}</span>
                <TeamsField row={row} editing={editing} />
              </span>
              <span className="ml-auto flex items-center gap-2">
                <span>{t("judgingPlanRooms", { count: row.rooms })}</span>
                {lack}
                <RoomStepper row={row} editing={editing} />
              </span>
            </div>
          </MobileRow>
        </div>
      );
    return (
      <div data-queue-row={row.id}>
        <MobileLinkRow
          href={queueHref(row) ?? ""}
          title={
            <span className="flex items-baseline justify-between gap-3">
              <span className="min-w-0">{name}</span>
              {end}
            </span>
          }
          leading={group?.shared && <SharedQueueIcon />}
          control={
            <RowActions
              menuOnly
              menuLabel={t("rowActionsAria", { name })}
              actions={rowActions(row)}
            />
          }
        >
          {bar && <span className="block w-full">{bar}</span>}
          <MobileFacts
            items={[
              { id: "teams", label: t("queueTeams"), value: <Teams row={row} /> },
              { id: "rooms", label: t("rooms"), value: row.rooms },
            ]}
          />
          {lack ?? <span className="min-w-0">{secondLine(row)}</span>}
        </MobileLinkRow>
      </div>
    );
  };

  return (
    <DataTable
      label={t("queueTeamQueues")}
      columns={columns}
      data={rows}
      getRowId={(row) => String(row.id)}
      onRowClick={editing && ((row) => editing.onOpen(row.id))}
      getRowHref={editing ? undefined : queueHref}
      rowName={(row) => row.name}
      rowActions={rowActions}
      empty={{ title: t("noQueuesYet"), art: "list" }}
      renderMobileRow={mobileRow}
    />
  );
}
