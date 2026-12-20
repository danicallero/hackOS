"use client";
import { useEffect, useState } from "react";
import { SegmentedControl } from "@/components/common/segmented-control";
import { Button } from "@/components/ui/button";
import { Tabs, TabsTrigger } from "@/components/ui/tabs";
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
    <Tabs value={view} onValueChange={(value) => onChange(value as ScheduleView)}>
      <SegmentedControl aria-label={t("scheduleView")}>
        <TabsTrigger value="list">{t("scheduleList")}</TabsTrigger>
        <TabsTrigger value="calendar">{t("scheduleCalendar")}</TabsTrigger>
      </SegmentedControl>
    </Tabs>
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
