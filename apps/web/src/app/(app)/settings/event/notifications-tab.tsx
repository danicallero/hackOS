"use client";

// H34, H38, H45, H51, #966: each part keeps its own capability and endpoint under one save and
// unsaved-change guard (R011).

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useState } from "react";
import { useCategorySaveState } from "@/hooks/use-category-save-state";
import { useSaveError } from "@/hooks/use-save-error";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { toast } from "@/lib/toast";
import { ConfigForm } from "./config-form";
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
  const { saveError, failSave, clearSaveError } = useSaveError(
    JSON.stringify([reminders.draft, judging.draft, liveActivities.draft]),
  );
  const [, setSaveState] = useCategorySaveState(dirty, onDirtyChange);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!dirty || invalid || pending) return;
    setPending(true);
    setSaveState("saving");
    clearSaveError();
    const changed = parts.filter((part) => part.dirty);
    const results = await Promise.allSettled(changed.map((part) => part.save()));
    if (results.every((result) => result.status === "fulfilled")) {
      setSaveState("saved");
      toast.success(t("saved"), { compactTitle: t("notificationsAutomationTitle") });
    } else {
      setSaveState("error");
      failSave(
        results
          .flatMap((result, index) => {
            if (result.status === "fulfilled") return [];
            const part = changed[index];
            const reason = apiErrorText(result.reason, t, t(part.saveErrorKey));
            return [`${t(part.titleKey)}: ${reason}`];
          })
          .join(" "),
      );
    }
    setPending(false);
  }

  return (
    <ConfigForm
      onSubmit={onSubmit}
      pending={pending}
      dirty={dirty}
      disabled={invalid}
      error={saveError}
      onDiscard={() => {
        for (const part of parts) part.discard();
      }}
    >
      {canEvent && <RemindersSection state={reminders} />}
      {canJudging && <JudgingAlertsSection state={judging} />}
      {canEvent && <LiveActivitiesSection state={liveActivities} />}
    </ConfigForm>
  );
}
