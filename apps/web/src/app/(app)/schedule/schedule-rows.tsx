"use client";

import { useDroppable } from "@dnd-kit/core";
import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useEffect, useState } from "react";
import { DateTimeInput } from "@/components/common/datetime-input";
import { PlainButton } from "@/components/common/plain-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TableCell, TableRow } from "@/components/ui/table";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { type DayGroup, type ScheduleDraft, scheduleTimeOfDay } from "./schedule-model";

export function DayGroupHeaderRow({
  group,
  colSpan,
  droppable,
  collapsed = false,
  onToggle,
}: {
  group: DayGroup;
  colSpan: number;
  droppable: boolean;
  collapsed?: boolean;
  /** Absent on a day holding only a draft row, which cannot be folded. */
  onToggle?: () => void;
}) {
  const { t } = useLocale();
  const { setNodeRef, isOver } = useDroppable({
    id: `day-${group.label}`,
    disabled: !droppable,
    data: { date: group.date },
  });
  return (
    <TableRow
      ref={droppable ? setNodeRef : undefined}
      className={cn("hover:bg-transparent", isOver && "ring-primary/40 ring-2")}
      title={droppable ? t("dropOnDayHint", { day: group.label }) : undefined}
    >
      <TableCell
        colSpan={colSpan}
        className="bg-muted/50 text-muted-foreground py-1.5 text-xs font-medium"
      >
        {onToggle ? (
          <PlainButton
            type="button"
            aria-expanded={!collapsed}
            onClick={onToggle}
            className="button-interaction sticky left-2 inline-flex items-center gap-2 rounded-control"
          >
            <CaretDownIcon
              aria-hidden="true"
              className={cn("size-3 transition-transform", collapsed && "-rotate-90")}
            />
            <span>{group.label}</span>
          </PlainButton>
        ) : (
          group.label
        )}
      </TableCell>
    </TableRow>
  );
}

/** H59 */
export function NewDayDropzoneRow({
  colSpan,
  open,
  onOpen,
  onCancel,
  onPickDate,
}: {
  colSpan: number;
  open: boolean;
  onOpen: () => void;
  onCancel: () => void;
  onPickDate: (dayKey: string) => void;
}) {
  const { t } = useLocale();
  const { setNodeRef, isOver } = useDroppable({ id: "new-day-dropzone" });
  const [date, setDate] = useState("");

  useEffect(() => {
    if (!open) setDate("");
  }, [open]);

  if (open) {
    return (
      <TableRow className="hover:bg-transparent">
        <TableCell colSpan={colSpan} className="border-t border-dashed py-2">
          <div className="flex flex-wrap items-center gap-2">
            <DateTimeInput
              autoFocus
              type="date"
              clearable={false}
              value={date}
              aria-label={t("newDayDateLabel")}
              className="w-auto"
              onChange={setDate}
              onKeyDown={(e) => {
                if (e.key === "Enter" && date) {
                  e.preventDefault();
                  onPickDate(date);
                }
                if (e.key === "Escape") onCancel();
              }}
            />
            <Button disabled={!date} onClick={() => date && onPickDate(date)}>
              {t("addAction")}
            </Button>
            <Button variant="ghost" onClick={onCancel}>
              {t("cancel")}
            </Button>
          </div>
        </TableCell>
      </TableRow>
    );
  }

  return (
    <TableRow ref={setNodeRef} className="hover:bg-transparent">
      <TableCell
        colSpan={colSpan}
        className={cn(
          "text-muted-foreground border-t border-dashed py-2 text-center text-xs",
          isOver && "bg-muted/50 text-foreground",
        )}
        // The button beside the label is the same action for keyboards.
        onDoubleClick={onOpen}
      >
        <span className="inline-flex flex-wrap items-center justify-center gap-2">
          {t("dropNewDayLabel")}
          <Button variant="ghost" onClick={onOpen}>
            <PlusIcon aria-hidden="true" className="size-3" />
            {t("newDateAction")}
          </Button>
        </span>
      </TableCell>
    </TableRow>
  );
}

/** H59 */
export function DraftActivityRow({
  colSpan,
  draft,
  saving,
  onCancel,
  onCreate,
}: {
  colSpan: number;
  draft: ScheduleDraft;
  saving: boolean;
  onCancel: () => void;
  onCreate: (title: string) => void;
}) {
  const { t, language } = useLocale();
  const [title, setTitle] = useState("");
  const trimmed = title.trim();

  return (
    <TableRow className="bg-muted/40 hover:bg-muted/40">
      <TableCell colSpan={colSpan} className="py-2">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            autoFocus
            value={title}
            aria-label={t("newActivityTitleLabel")}
            placeholder={t("newActivityTitlePlaceholder")}
            className="w-full max-w-sm"
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && trimmed && !saving) {
                e.preventDefault();
                onCreate(trimmed);
              }
              if (e.key === "Escape") onCancel();
            }}
          />
          <span className="text-muted-foreground text-xs tabular-nums">
            {scheduleTimeOfDay(draft.startsAt, language)}–
            {scheduleTimeOfDay(draft.endsAt, language)}
          </span>
          <Button disabled={!trimmed || saving} onClick={() => onCreate(trimmed)} loading={saving}>
            {t("addAction")}
          </Button>
          <Button variant="ghost" onClick={onCancel}>
            {t("cancel")}
          </Button>
        </div>
      </TableCell>
    </TableRow>
  );
}
