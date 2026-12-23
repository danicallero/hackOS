"use client";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useEffect, useId, useState } from "react";
import { DateTimeInput } from "@/components/common/datetime-input";
import { SegmentedControl } from "@/components/common/segmented-control";
import { toDatetimeLocal } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { logisticsApi } from "@/lib/logistics";
import { toast } from "@/lib/toast";
import {
  cleanScheduleForm,
  EMPTY_SCHEDULE_FORM,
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
/** On a phone it is a button over the native date field, to share the row with the view switch. */
export function ScheduleAddDay({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useLocale();
  const id = useId();
  return (
    <div className="relative flex h-control shrink-0 items-center gap-2 rounded-control max-sm:border max-sm:px-3 max-sm:has-focus-visible:ring-[3px] max-sm:has-focus-visible:ring-ring/50">
      <PlusIcon aria-hidden="true" className="size-4 sm:hidden" />
      <label htmlFor={id} className="type-label whitespace-nowrap">
        {t("scheduleCalendarAddDay")}
      </label>
      <div className="max-sm:absolute max-sm:inset-0 max-sm:opacity-0">
        <DateTimeInput
          id={id}
          type="date"
          clearable={false}
          className="w-auto max-sm:w-full"
          value={value}
          onChange={onChange}
          onClick={(event) => {
            if (window.matchMedia("(width < 40rem)").matches) event.currentTarget.showPicker?.();
          }}
        />
      </div>
    </div>
  );
}
export function ScheduleCreateModal({
  open,
  range,
  onClose,
  onCreated,
}: {
  open: boolean;
  range: { startsAt: string; endsAt: string } | null;
  onClose: () => void;
  onCreated: () => void;
}) {
  const { t } = useLocale();
  return (
    <ScheduleFormModal
      open={open}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("newScheduleItem")}
      submitLabel={t("newItem")}
      initial={
        range
          ? {
              ...EMPTY_SCHEDULE_FORM,
              startsAt: toDatetimeLocal(range.startsAt),
              endsAt: toDatetimeLocal(range.endsAt),
            }
          : EMPTY_SCHEDULE_FORM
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
