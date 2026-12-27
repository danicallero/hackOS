"use client";

import { DEFAULT_ACTIVITY_KIND, toActivityKind } from "@hackos/shared/activity-kinds";
import { instantToWallClock } from "@hackos/shared/event-time";
import { resolveScheduleText } from "@hackos/shared/localized-text";
import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import { PlainButton } from "@/components/common/plain-button";
import { timeBlockClass, timeBlockTitleClass } from "@/components/common/time-grid";
import { SCHEDULE_CATEGORY_STYLES } from "@/components/public/schedule-category-styles";
import { HoverHint } from "@/components/ui/tooltip";
import { useLocale } from "@/lib/i18n";
import type { PublicScheduleItem } from "@/lib/logistics";
import { SNAP_MINUTES } from "@/lib/timeline-geometry";
import { cn } from "@/lib/utils";
import type { CalendarPiece, EditMode } from "./calendar-model";

const EDGE_PX = 8;
/** A finger is less precise than a pointer. */
const TOUCH_EDGE_PX = 16;

export function CalendarItem({
  piece,
  row,
  zone,
  style,
  canEdit,
  dragging,
  hintId,
  onDragStart,
  onEdit,
  onNudge,
}: {
  piece: CalendarPiece<PublicScheduleItem>;
  row: number;
  zone: string;
  style: React.CSSProperties;
  canEdit: boolean;
  dragging: boolean;
  hintId: string;
  onDragStart: (event: React.PointerEvent, mode: EditMode) => void;
  onEdit: () => void;
  onNudge: (mode: EditMode, minutes: number) => void;
}) {
  const { language } = useLocale();
  const { item } = piece;
  const { title, location } = resolveScheduleText(item, language);
  const from = instantToWallClock(item.startsAt, zone).replace("T", " ");
  const to = instantToWallClock(item.endsAt, zone).replace("T", " ");
  const time = `${from.slice(11, 16)}–${to.slice(11, 16)}`;
  const label = [title, `${from}–${to}`, location].filter(Boolean).join(", ");
  const freeSlot = item.sponsorSlot === true && !item.claimedBy;
  const height = Number(style.height);
  const className = cn(
    timeBlockClass(height),
    "bg-background",
    SCHEDULE_CATEGORY_STYLES[toActivityKind(item.type) ?? DEFAULT_ACTIVITY_KIND],
    freeSlot && "border-dashed border-chart-1 bg-background",
  );
  const body = (
    <span aria-hidden="true" className="flex w-full min-w-0 flex-col">
      <span className={timeBlockTitleClass(height)}>{title}</span>
      {height >= 42 && <span className="truncate text-xs tabular-nums opacity-80">{time}</span>}
      {height >= 88 && location && (
        <span className="mt-1 flex min-w-0 items-center gap-1 text-xs opacity-80">
          <MapPinIcon aria-hidden="true" className="size-3 shrink-0" />
          <span className="truncate">{location}</span>
        </span>
      )}
    </span>
  );

  if (!canEdit)
    return (
      <HoverHint text={label}>
        <span
          data-travels={item.id}
          role="img"
          aria-label={label}
          className={className}
          style={style}
        >
          {body}
        </span>
      </HoverHint>
    );

  const startsHere = piece.span.start >= row * 1440;
  const endsHere = piece.span.end <= (row + 1) * 1440;
  return (
    <HoverHint text={label}>
      <PlainButton
        type="button"
        data-item-id={item.id}
        data-travels={item.id}
        className={cn(
          className,
          "group/block cursor-grab touch-manipulation select-none [-webkit-touch-callout:none] focus-inset",
          dragging && "border-dashed opacity-40",
        )}
        style={style}
        onPointerDown={(event) => {
          event.stopPropagation();
          const box = event.currentTarget.getBoundingClientRect();
          const y = event.clientY - box.top;
          const edge = Math.min(
            event.pointerType === "touch" ? TOUCH_EDGE_PX : EDGE_PX,
            box.height / 3,
          );
          onDragStart(
            event,
            y <= edge && startsHere ? "start" : y >= box.height - edge && endsHere ? "end" : "move",
          );
        }}
        onClick={(event) => {
          if (event.detail === 0) onEdit();
        }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
          event.preventDefault();
          onNudge(
            event.shiftKey ? "end" : event.altKey ? "start" : "move",
            event.key === "ArrowDown" ? SNAP_MINUTES : -SNAP_MINUTES,
          );
        }}
        aria-label={label}
        aria-describedby={hintId}
      >
        {body}
        {startsHere && <EdgeGrip className="top-0" />}
        {endsHere && <EdgeGrip className="bottom-0" />}
      </PlainButton>
    </HoverHint>
  );
}

function EdgeGrip({ className }: { className: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "absolute inset-x-0 flex h-2 max-h-1/3 cursor-ns-resize items-center justify-center opacity-0 group-hover/block:opacity-50 group-focus-visible/block:opacity-50 pointer-coarse:opacity-50",
        className,
      )}
    >
      <span className="h-0.5 w-6 rounded-full bg-current" />
    </span>
  );
}
