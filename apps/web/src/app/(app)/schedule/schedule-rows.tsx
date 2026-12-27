"use client";

import { useDroppable } from "@dnd-kit/core";
import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useEffect, useState } from "react";
import { DateTimeInput } from "@/components/common/datetime-input";
import { PlainButton } from "@/components/common/plain-button";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { TableCell, TableRow } from "@/components/ui/table";
import { HoverHint } from "@/components/ui/tooltip";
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
    data: { date: group.date, label: group.label },
  });
  return (
    <HoverHint text={droppable ? t("dropOnDayHint", { day: group.label }) : undefined}>
      <TableRow
        ref={droppable ? setNodeRef : undefined}
        className={cn(
          "hover:bg-transparent has-aria-expanded:bg-transparent",
          isOver && "ring-primary/40 ring-2",
        )}
      >
        <TableCell
          colSpan={colSpan}
          className="bg-muted/50 text-muted-foreground py-1.5 type-label"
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
                className={cn(
                  "size-3 transition-transform duration-(--motion-base)",
                  collapsed && "-rotate-90",
                )}
              />
              <span>{group.label}</span>
            </PlainButton>
          ) : (
            group.label
          )}
        </TableCell>
      </TableRow>
    </HoverHint>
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
  const { setNodeRef, isOver } = useDroppable({
    id: "new-day-dropzone",
    data: { label: t("newDateAction") },
  });
  const [date, setDate] = useState("");
  const [checked, setChecked] = useState(false);
  const missing = checked && !date;

  useEffect(() => {
    if (open) return;
    setDate("");
    setChecked(false);
  }, [open]);

  if (open) {
    return (
      <TableRow className="hover:bg-transparent">
        <TableCell colSpan={colSpan} className="border-t border-dashed py-2">
          <div className="flex flex-wrap items-center gap-2">
            <DateTimeInput
              id="schedule-new-date"
              autoFocus
              type="date"
              aria-invalid={missing}
              aria-describedby={missing ? "schedule-new-date-error" : undefined}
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
            <Button
              onClick={() => {
                if (date) return onPickDate(date);
                setChecked(true);
                document.getElementById("schedule-new-date")?.focus();
              }}
            >
              {t("newDateAction")}
            </Button>
            <Button variant="outline" onClick={onCancel}>
              {t("cancel")}
            </Button>
            {missing && <FieldError id="schedule-new-date-error">{t("dateRequired")}</FieldError>}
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
          "border-t border-dashed py-2 text-center type-meta",
          isOver && "bg-muted/50 text-foreground",
        )}
        // The button beside the label is the same action for keyboards.
        onDoubleClick={onOpen}
      >
        <span className="inline-flex flex-wrap items-center justify-center gap-2">
          {t("dropNewDayLabel")}
          <Button variant="outline" onClick={onOpen}>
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
  const [checked, setChecked] = useState(false);
  const trimmed = title.trim();
  const missing = checked && !trimmed;

  return (
    <TableRow className="bg-muted/40 hover:bg-muted/40">
      <TableCell colSpan={colSpan} className="py-2">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            id="schedule-draft-title"
            autoFocus
            value={title}
            aria-invalid={missing}
            aria-describedby={missing ? "schedule-draft-title-error" : undefined}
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
          <span className="type-meta tabular-nums">
            {scheduleTimeOfDay(draft.startsAt, language)}–
            {scheduleTimeOfDay(draft.endsAt, language)}
          </span>
          <Button
            onClick={() => {
              if (trimmed) return onCreate(trimmed);
              setChecked(true);
              document.getElementById("schedule-draft-title")?.focus();
            }}
            loading={saving}
          >
            {t("newItem")}
          </Button>
          <Button variant="outline" onClick={onCancel}>
            {t("cancel")}
          </Button>
          {missing && (
            <FieldError id="schedule-draft-title-error">{t("sponsorTitleRequired")}</FieldError>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}
