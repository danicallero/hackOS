"use client";

// Everything the event sends by itself: activity reminders, judging alerts and
// Live Activities (H34, H38, H45, H51, #966). Each part keeps its own
// capability and endpoint; they share one save and unsaved-change guard (R011).

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useState } from "react";
import { FormActions } from "@/components/common/form-actions";
import { SectionCard } from "@/components/common/section-card";
import { useCategorySaveState } from "@/hooks/use-category-save-state";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { toast } from "@/lib/toast";
import { JudgingAlertsSection, useJudgingAlerts } from "./judging-alerts-section";
import { LiveActivitiesSection, useLiveActivities } from "./live-activities-section";
import { RemindersSection, useReminders } from "./reminders-section";

export function NotificationsTab({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const { t } = useLocale();
  const canEvent = useCan(CAPABILITIES.EVENT_MANAGE);
  const canJudging = useCan(CAPABILITIES.QUEUE_ADMIN);
  const reminders = useReminders(canEvent);
  const judging = useJudgingAlerts(canJudging);
  const liveActivities = useLiveActivities(canEvent);
  const [pending, setPending] = useState(false);

  const parts = [reminders.part, judging.part, liveActivities.part];
  const dirty = parts.some((part) => part.dirty);
  const invalid = parts.some((part) => part.invalid);
  const [saveState, setSaveState] = useCategorySaveState(dirty, onDirtyChange);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!dirty || invalid || pending) return;
    setPending(true);
    setSaveState("saving");
    const changed = parts.filter((part) => part.dirty);
    const results = await Promise.allSettled(changed.map((part) => part.save()));
    results.forEach((result, index) => {
      if (result.status === "fulfilled") return;
      const part = changed[index];
      toast.error(apiErrorText(result.reason, t, t(part.saveErrorKey)), t(part.titleKey));
    });
    if (results.every((result) => result.status === "fulfilled")) {
      setSaveState("saved");
      toast.success(t("saved"), { compactTitle: t("notificationsAutomationTitle") });
    } else {
      setSaveState("error");
    }
    setPending(false);
  }

  return (
    <form onSubmit={onSubmit} noValidate className="max-w-4xl">
      <SectionCard
        variant="plain"
        stickyFooter
        bodyClassName="space-y-6 pt-0"
        footer={
          parts.some((part) => part.loaded) && (
            <FormActions pending={pending} state={saveState} disabled={!dirty || invalid} />
          )
        }
      >
        {canEvent && <RemindersSection state={reminders} />}
        {canJudging && <JudgingAlertsSection state={judging} />}
        {canEvent && <LiveActivitiesSection state={liveActivities} />}
      </SectionCard>
    </form>
  );
}
