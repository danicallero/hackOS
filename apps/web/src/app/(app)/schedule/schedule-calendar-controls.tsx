"use client";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useEffect, useId, useState } from "react";
import { Calendar } from "@/components/common/calendar";
import { DateTimeInput } from "@/components/common/datetime-input";
import { SegmentedControl } from "@/components/common/segmented-control";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toDatetimeLocal } from "@/lib/datetime";
import { useEventTimeZone } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, type PublicScheduleItem } from "@/lib/logistics";
import { toast } from "@/lib/toast";
import { calendarDays, eventDays } from "./calendar-model";
import { usePublicEvent } from "./schedule-calendar";
import {
  cleanScheduleForm,
  emptyScheduleForm,
  pendingOwnerToInput,
  ScheduleFormModal,
} from "./schedule-form-modal";

export type ScheduleView = "list" | "calendar";
export function useScheduleView() {
  const [view, setView] = useState<ScheduleView>("list");
  useEffect(() => {
    try {
      if (localStorage.getItem("schedule-view") === "calendar") setView("calendar");
    } catch {}
  }, []);
  function chooseView(next: ScheduleView) {
    setView(next);
    try {
      localStorage.setItem("schedule-view", next);
    } catch {}
  }
  return [view, chooseView] as const;
}
export function ScheduleViewSwitch({
  view,
  onChange,
}: {
  view: ScheduleView;
  onChange: (view: ScheduleView) => void;
}) {
  const { t } = useLocale();
  return (
    <SegmentedControl
      label={t("scheduleView")}
      value={view}
      onValueChange={onChange}
      items={[
        { value: "list", label: t("scheduleList") },
        { value: "calendar", label: t("scheduleCalendar") },
      ]}
    />
  );
}
/** On a phone it is a button that opens the calendar, to share the row with the view switch. */
export function ScheduleAddDay({
  items,
  value,
  onChange,
}: {
  items: PublicScheduleItem[];
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useLocale();
  const zone = useEventTimeZone();
  const lastDay = calendarDays(items, eventDays(usePublicEvent(), zone), "", zone).at(-1);
  const id = useId();
  const [open, setOpen] = useState(false);
  const label = t("scheduleCalendarAddDay");
  return (
    <>
      <div className="flex shrink-0 items-center gap-2 max-sm:hidden">
        <label htmlFor={id} className="type-label whitespace-nowrap">
          {label}
        </label>
        <DateTimeInput
          id={id}
          type="date"
          clearable={false}
          className="w-44"
          value={value}
          initialDay={lastDay}
          onChange={onChange}
        />
      </div>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" className="sm:hidden">
            <PlusIcon aria-hidden="true" />
            {label}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          aria-label={label}
          className="w-auto p-(--inset-compact)"
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          <Calendar
            value={value}
            initialDay={lastDay}
            onSelect={(day) => {
              setOpen(false);
              onChange(day);
            }}
          />
        </PopoverContent>
      </Popover>
    </>
  );
}
export function ScheduleCreateModal({
  open,
  range,
  onClose,
  onCreated,
  offerTranslations,
}: {
  open: boolean;
  range: { startsAt: string; endsAt: string } | null;
  onClose: () => void;
  onCreated: () => void;
  /** H50 */
  offerTranslations?: (item: PublicScheduleItem) => void;
}) {
  const { t, language } = useLocale();
  return (
    <ScheduleFormModal
      open={open}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("newScheduleItem")}
      submitLabel={t("newItem")}
      onSaved={offerTranslations}
      initial={
        range
          ? {
              ...emptyScheduleForm(language),
              startsAt: toDatetimeLocal(range.startsAt),
              endsAt: toDatetimeLocal(range.endsAt),
            }
          : emptyScheduleForm(language)
      }
      onSubmit={async (values, owners, rsvp) => {
        const created = await logisticsApi.createSchedule({
          ...cleanScheduleForm(values),
          ...(rsvp ? { rsvp } : {}),
        });
        await Promise.all(
          owners.map((owner) =>
            logisticsApi.addScheduleOwner(created.id, pendingOwnerToInput(owner)),
          ),
        );
        toast.success(t("scheduleItemCreated"), { compactTitle: t("toastCreateActivity") });
        onClose();
        onCreated();
        return created;
      }}
    />
  );
}
