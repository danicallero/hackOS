"use client";

import {
  type CollisionDetection,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
} from "@dnd-kit/core";
import { turnsOfRooms } from "@hackos/shared/judging-plan";
import { useState } from "react";
import { DragHandle, LIFTED, SortableOverlay } from "@/components/common/drag-handle";
import { PlainButton } from "@/components/common/plain-button";
import { SortableArea } from "@/components/common/sortable-area";
import { surfaceVariants } from "@/components/ui/surface";
import { toDatetimeLocal } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { type PlanQueueView, type PlanRoomView, type PlanView, planInput } from "./plan-model";
import { usePlanTime } from "./plan-text";
import { TrialMark } from "./trial-mark";

/** H29, H39: one line per room under its queue, with a block for each team it judges. */

export type PlanSelection = { kind: "queue" | "room"; id: number };

const HOUR_WIDTH = 120;
const NO_QUEUE = "none";
/** So that the end of the judging never sits on the edge. */
const ROOM_AFTER_END = 15;

const overPointer: CollisionDetection = (args) => {
  const under = pointerWithin(args);
  return under.length > 0 ? under : rectIntersection(args);
};

const percent = (minutes: number, size: number) => `${(minutes / size) * 100}%`;
const place = (from: number, to: number, size: number): React.CSSProperties => ({
  left: percent(from, size),
  width: percent(to - from, size),
});

const STRIPES: React.CSSProperties = {
  backgroundImage:
    "repeating-linear-gradient(135deg, var(--destructive) 0 2px, transparent 2px 6px)",
};

/** Whole hours of the clock, or of the judging while it has no start. */
function hourMarks(origin: string | null, size: number) {
  const minute = origin === null ? 0 : Number(toDatetimeLocal(origin).slice(14, 16));
  const first = (60 - minute) % 60;
  return Array.from(
    { length: Math.max(0, Math.floor((size - first) / 60) + 1) },
    (_, index) => first + index * 60,
  );
}

const ROW = "grid grid-cols-[var(--plan-names)_minmax(0,1fr)] items-stretch";
const NAMES = "sticky left-0 z-raised flex min-w-0 items-center gap-1 bg-background pr-2";

function Lane({
  view,
  size,
  marks,
  children,
}: {
  view: PlanView;
  size: number;
  marks: number[];
  children?: React.ReactNode;
}) {
  const { length, marginMinutes } = view;
  return (
    <div className="relative min-w-0">
      {marks.map((minute) => (
        <span
          key={minute}
          aria-hidden="true"
          className="absolute inset-y-0 border-l opacity-60"
          style={{ left: percent(minute, size) }}
        />
      ))}
      {length !== null && marginMinutes > 0 && (
        <span
          aria-hidden="true"
          className="absolute inset-y-0 bg-warning/10"
          style={place(Math.max(0, length - marginMinutes), length, size)}
        />
      )}
      {children}
      {length !== null && (
        <span
          aria-hidden="true"
          data-plan-end=""
          className="absolute inset-y-0 z-1 border-l-2 border-foreground"
          style={{ left: percent(length, size) }}
        />
      )}
    </div>
  );
}

function Turns({
  room,
  turns,
  cycle,
  length,
  size,
}: {
  room: PlanRoomView;
  turns: { freeIn: number; teams: number } | undefined;
  cycle: number;
  length: number | null;
  size: number;
}) {
  const from = turns?.freeIn ?? room.busyFor;
  return (
    <>
      {room.busyFor > 0 && (
        <span
          aria-hidden="true"
          className="absolute inset-y-1 rounded-mark bg-foreground/40"
          style={place(0, room.busyFor, size)}
        />
      )}
      {Array.from({ length: turns?.teams ?? 0 }, (_, index) => {
        const start = from + index * cycle;
        const late = length !== null && start + cycle > length;
        return (
          <span
            key={start}
            aria-hidden="true"
            data-plan-turn={late ? "late" : "on-time"}
            className={cn(
              "absolute inset-y-1 border-r border-background",
              late
                ? "bg-destructive/20 outline -outline-offset-1 outline-destructive"
                : "bg-primary/60",
            )}
            style={{ ...place(start, start + cycle, size), ...(late ? STRIPES : undefined) }}
          />
        );
      })}
    </>
  );
}

function RoomLine({
  room,
  selected,
  summary,
  onSelect,
  children,
}: {
  room: PlanRoomView;
  selected: boolean;
  summary: string;
  onSelect: () => void;
  children: React.ReactNode;
}) {
  const { t } = useLocale();
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `room-${room.id}`,
    disabled: room.busy,
  });
  return (
    <li ref={setNodeRef} className={cn(ROW, "min-h-8", isDragging && "opacity-50")}>
      <div className={cn(NAMES, selected && "bg-muted")}>
        <DragHandle
          attributes={attributes}
          listeners={listeners}
          disabled={room.busy}
          label={t("judgingPlanDragRoom", { room: room.name })}
        />
        <PlainButton
          type="button"
          aria-pressed={selected}
          onClick={onSelect}
          className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left text-sm"
        >
          <span className="truncate">{room.name}</span>
          {room.trial && <TrialMark />}
          <span className="sr-only">{summary}</span>
        </PlainButton>
      </div>
      {children}
    </li>
  );
}

function QueueGroup({
  id,
  name,
  children,
}: {
  id: number | null;
  name: string;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: id ?? NO_QUEUE, data: { label: name } });
  return (
    <section
      ref={setNodeRef}
      aria-label={name}
      data-plan-queue={id ?? NO_QUEUE}
      className={cn(
        "border-t py-1",
        isOver && "bg-primary/5 outline-2 -outline-offset-2 outline-primary",
      )}
    >
      {children}
    </section>
  );
}

export function PlanTimeline({
  view,
  spread,
  selection,
  onSelect,
  onMove,
}: {
  view: PlanView;
  /** After a simulation, the average and the worst end of each queue. */
  spread: Map<number, { averageFinish: number; worstFinish: number }> | null;
  selection: PlanSelection | null;
  onSelect: (selection: PlanSelection) => void;
  onMove: (roomId: number, queueId: number | null) => void;
}) {
  const { t } = useLocale();
  const time = usePlanTime(view.origin);
  const [lifted, setLifted] = useState<PlanRoomView | null>(null);
  const rooms = [...view.queues.flatMap((queue) => queue.rooms), ...view.spareRooms];
  const lines = view.queues.map((queue) => {
    const input = planInput(queue);
    const turns = turnsOfRooms(input);
    return { queue, turnsOf: new Map(input.rooms.map((room, index) => [room.id, turns[index]])) };
  });
  const last = Math.max(
    view.length ?? 0,
    ...view.queues.map((queue) => view.plan.queues.get(queue.id)?.finishesIn ?? 0),
    ...[...(spread?.values() ?? [])].map((queue) => queue.worstFinish),
  );
  const size = Math.max(60, last + ROOM_AFTER_END);
  const marks = hourMarks(view.origin, size);
  const lane = { view, size, marks };
  const isSelected = (kind: PlanSelection["kind"], id: number) =>
    selection?.kind === kind && selection.id === id;

  const summaryOf = (queue: PlanQueueView) => {
    const end = view.plan.queues.get(queue.id)?.finishesIn ?? null;
    const teams = t("judgingPlanTeams", { count: queue.teams });
    return end === null
      ? `${teams}, ${t("judgingPlanNoRoomYet")}`
      : `${teams}, ${t("judgingPlanUntil", { time: time(end) })}`;
  };

  return (
    <SortableArea
      collisionDetection={overPointer}
      onDragStart={({ active }) =>
        setLifted(rooms.find((room) => `room-${room.id}` === active.id) ?? null)
      }
      onDragCancel={() => setLifted(null)}
      onDragEnd={({ over }) => {
        setLifted(null);
        if (!over || !lifted) return;
        const queueId = over.id === NO_QUEUE ? null : Number(over.id);
        if (queueId !== lifted.queueId) onMove(lifted.id, queueId);
      }}
    >
      <section
        aria-label={t("judgingPlanTimeline")}
        data-plan-timeline=""
        className={cn(surfaceVariants({ padding: "none" }), "overflow-x-auto bg-background")}
      >
        <div
          className="[--plan-names:9.5rem] sm:[--plan-names:16rem]"
          style={{
            minWidth: `calc(var(--plan-names) + ${Math.round((size / 60) * HOUR_WIDTH)}px)`,
          }}
        >
          <div className={cn(ROW, "h-8")} aria-hidden="true">
            <div className={NAMES} />
            <div className="relative type-meta tabular-nums">
              {marks.map((minute) => (
                <span
                  key={minute}
                  className="absolute bottom-1 pl-1"
                  style={{ left: percent(minute, size) }}
                >
                  {time(minute)}
                </span>
              ))}
              {view.length !== null && (
                <span
                  className="absolute top-0 z-1 -translate-x-1/2 bg-background px-1 font-semibold whitespace-nowrap text-foreground"
                  style={{ left: percent(view.length, size) }}
                >
                  {t("judgingPlanEndMark")}
                </span>
              )}
            </div>
          </div>
          {lines.map(({ queue, turnsOf }) => {
            const ends = spread?.get(queue.id);
            const cycle = queue.presentationMinutes + queue.preparationMinutes;
            return (
              <QueueGroup key={queue.id} id={queue.id} name={queue.name}>
                <div className={cn(ROW, "min-h-8")}>
                  <div className={cn(NAMES, "pl-2", isSelected("queue", queue.id) && "bg-muted")}>
                    <PlainButton
                      type="button"
                      aria-pressed={isSelected("queue", queue.id)}
                      onClick={() => onSelect({ kind: "queue", id: queue.id })}
                      className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left type-label"
                    >
                      <span className="truncate">{queue.name}</span>
                      {queue.trial && <TrialMark />}
                    </PlainButton>
                  </div>
                  <Lane {...lane}>
                    <span className="sticky left-(--plan-names) z-2 inline-flex min-h-8 items-center px-2 type-meta whitespace-nowrap">
                      {summaryOf(queue)}
                    </span>
                    {ends && (
                      <span
                        role="img"
                        aria-label={t("judgingPlanSpread", {
                          average: time(ends.averageFinish),
                          worst: time(ends.worstFinish),
                        })}
                        data-plan-spread=""
                        className="absolute inset-y-2.5 z-1 border-x-2 border-foreground before:absolute before:inset-x-0 before:top-1/2 before:border-t-2 before:border-dashed before:border-foreground"
                        style={place(
                          ends.averageFinish,
                          Math.max(ends.worstFinish, ends.averageFinish + 1),
                          size,
                        )}
                      />
                    )}
                  </Lane>
                </div>
                <ul>
                  {queue.rooms.map((room) => {
                    const turns = turnsOf.get(room.id);
                    return (
                      <RoomLine
                        key={room.id}
                        room={room}
                        selected={isSelected("room", room.id)}
                        summary={t("judgingPlanTeams", { count: turns?.teams ?? 0 })}
                        onSelect={() => onSelect({ kind: "room", id: room.id })}
                      >
                        <Lane {...lane}>
                          <Turns
                            room={room}
                            turns={turns}
                            cycle={cycle}
                            length={view.length}
                            size={size}
                          />
                        </Lane>
                      </RoomLine>
                    );
                  })}
                </ul>
              </QueueGroup>
            );
          })}
          <QueueGroup id={null} name={t("judgingPlanSpareRooms")}>
            <div className={cn(ROW, "min-h-8")}>
              <div className={cn(NAMES, "pl-2 type-label text-muted-foreground")}>
                {t("judgingPlanSpareRooms")}
              </div>
              <Lane {...lane}>
                {view.spareRooms.length === 0 && (
                  <span className="sticky left-(--plan-names) z-2 inline-flex min-h-8 items-center px-2 type-meta whitespace-nowrap">
                    {t("judgingPlanNoSpareRooms")}
                  </span>
                )}
              </Lane>
            </div>
            <ul>
              {view.spareRooms.map((room) => (
                <RoomLine
                  key={room.id}
                  room={room}
                  selected={isSelected("room", room.id)}
                  summary={t("judgingPlanSpareRooms")}
                  onSelect={() => onSelect({ kind: "room", id: room.id })}
                >
                  <Lane {...lane} />
                </RoomLine>
              ))}
            </ul>
          </QueueGroup>
        </div>
      </section>
      <SortableOverlay>
        {lifted && (
          <div className={cn("inline-block rounded-control bg-card px-3 py-2 text-sm", LIFTED)}>
            {lifted.name}
          </div>
        )}
      </SortableOverlay>
    </SortableArea>
  );
}
