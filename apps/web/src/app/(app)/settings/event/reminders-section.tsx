"use client";

// The event-level switch and lead time of the schedule-item reminder (H45, H51).
// People's own opt-ins stay in their preferences.

import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import {
  type NotificationAutomationSettings,
  SCHEDULE_REMINDER_LEAD_MINUTES_MAX,
  SCHEDULE_REMINDER_LEAD_MINUTES_MIN,
} from "@hackos/shared/notification-automation";
import { RowGroup, SwitchRow } from "@/components/common/form-rows";
import { AnnotatedSection } from "@/components/common/settings-layout";
import { SkeletonRows } from "@/components/common/skeletons";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { SettingsLoadState } from "./settings-load-state";
import { TimingField } from "./timing-field";
import { useSettingsDraft } from "./use-settings-draft";

const PATH = "/api/notifications/automation";

interface Draft {
  scheduleRemindersEnabled: boolean;
  /** Null while the field is empty or out of range. */
  scheduleReminderLeadMinutes: number | null;
}

export function useReminders(enabled: boolean) {
  const resource = useServerResource(
    [PATH],
    (signal) => api.get<NotificationAutomationSettings>(PATH, { signal }),
    { enabled },
  );
  useLiveReload(REALTIME_SCOPES.PUBLIC_CONTENT, [EVENTS.DATA_CHANGED], resource.reload);

  return useSettingsDraft<NotificationAutomationSettings, Draft>({
    resource,
    toDraft: (settings) => ({
      scheduleRemindersEnabled: settings.scheduleRemindersEnabled,
      scheduleReminderLeadMinutes: settings.scheduleReminderLeadMinutes,
    }),
    isSame: (a, b) =>
      a.scheduleRemindersEnabled === b.scheduleRemindersEnabled &&
      a.scheduleReminderLeadMinutes === b.scheduleReminderLeadMinutes,
    isInvalid: (draft) =>
      draft.scheduleRemindersEnabled && draft.scheduleReminderLeadMinutes === null,
    write: (draft) =>
      api.put<NotificationAutomationSettings>(PATH, {
        scheduleRemindersEnabled: draft.scheduleRemindersEnabled,
        scheduleReminderLeadMinutes: draft.scheduleReminderLeadMinutes ?? undefined,
      }),
    titleKey: "scheduleRemindersGroup",
    saveErrorKey: "couldNotSaveNotificationSettings",
  });
}

export function RemindersSection({ state }: { state: ReturnType<typeof useReminders> }) {
  const { t } = useLocale();
  const { draft, data, update } = state;
  return (
    <AnnotatedSection title={t("scheduleRemindersGroup")}>
      {draft && data ? (
        <RowGroup>
          <SwitchRow
            id="schedule-reminders-enabled"
            label={t("activityReminders")}
            checked={draft.scheduleRemindersEnabled}
            onCheckedChange={(scheduleRemindersEnabled) =>
              update((current) => ({ ...current, scheduleRemindersEnabled }))
            }
          />
          {draft.scheduleRemindersEnabled && (
            <TimingField
              id="schedule-reminder-lead"
              label={t("scheduleReminderLead")}
              value={draft.scheduleReminderLeadMinutes}
              defaultValue={data.defaultScheduleReminderLeadMinutes}
              min={SCHEDULE_REMINDER_LEAD_MINUTES_MIN}
              max={SCHEDULE_REMINDER_LEAD_MINUTES_MAX}
              onChange={(scheduleReminderLeadMinutes) =>
                update((current) => ({ ...current, scheduleReminderLeadMinutes }))
              }
            />
          )}
        </RowGroup>
      ) : (
        <SettingsLoadState
          error={state.error}
          errorKey="couldNotLoadNotificationSettings"
          onRetry={state.reload}
        >
          <SkeletonRows rows={3} compact />
        </SettingsLoadState>
      )}
    </AnnotatedSection>
  );
}
