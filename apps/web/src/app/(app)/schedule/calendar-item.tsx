"use client";

import { instantToWallClock } from "@hackos/shared/event-time";
import { DAY_MINUTES, SNAP_MINUTES } from "@/lib/timeline-geometry";
import type { CalendarPiece, EditMode } from "./calendar-model";

export function CalendarItem({
  piece,
  row,
  zone,
  canEdit,
  dragging,
  hintId,
  onDragStart,
  onEdit,
  onNudge,
}: {
  piece: CalendarPiece;
  row: number;
  zone: string;
  canEdit: boolean;
  dragging: boolean;
  hintId: string;
  onDragStart: (event: React.PointerEvent, mode: EditMode) => void;
  onEdit: () => void;
  onNudge: (mode: EditMode, minutes: number) => void;
}) {
  const style = {
    left: `${(piece.start / DAY_MINUTES) * 100}%`,
    width: `${((piece.end - piece.start) / DAY_MINUTES) * 100}%`,
    top: `${piece.lane * 40 + 4}px`,
    height: "32px",
  };
  const label = `${piece.item.title}, ${instantToWallClock(piece.item.startsAt, zone).replace("T", " ")}–${instantToWallClock(piece.item.endsAt, zone).replace("T", " ")}`;
  if (!canEdit)
    return (
      <span
        className="absolute overflow-hidden rounded bg-chart-1 px-2 text-xs leading-8 font-medium text-background text-ellipsis whitespace-nowrap"
        style={style}
        title={label}
      >
        <span aria-hidden="true">{piece.item.title}</span>
        <span className="sr-only">{label}</span>
      </span>
    );
  const startsHere = piece.span.start >= row * DAY_MINUTES;
  const endsHere = piece.span.end <= (row + 1) * DAY_MINUTES;
  return (
    <button
      type="button"
      data-item-id={piece.item.id}
      className="absolute cursor-grab touch-none overflow-hidden rounded bg-chart-1 px-2 text-left text-xs font-medium text-background text-ellipsis whitespace-nowrap focus-visible:outline-2 focus-visible:outline-ring"
      style={{ ...style, opacity: dragging ? 0.3 : 1 }}
      onPointerDown={(event) => {
        event.stopPropagation();
        const box = event.currentTarget.getBoundingClientRect();
        const x = event.clientX - box.left;
        const edge = Math.min(8, box.width / 3);
        onDragStart(
          event,
          x <= edge && startsHere ? "start" : x >= box.width - edge && endsHere ? "end" : "move",
        );
      }}
      onClick={(event) => {
        if (event.detail === 0) onEdit();
      }}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        onNudge(
          event.shiftKey ? "end" : event.altKey ? "start" : "move",
          event.key === "ArrowRight" ? SNAP_MINUTES : -SNAP_MINUTES,
        );
      }}
      aria-label={label}
      aria-describedby={hintId}
      title={piece.item.title}
    >
      {startsHere && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-2 left-0.5 w-0.5 rounded bg-background/70"
        />
      )}
      {endsHere && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-2 right-0.5 w-0.5 rounded bg-background/70"
        />
      )}
      {piece.item.title}
    </button>
  );
}
