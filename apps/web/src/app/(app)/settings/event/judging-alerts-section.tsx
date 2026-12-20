"use client";

// The automatic "you're up soon" notice and the staff warning for a team that
// has been called too long (H34, H38); QUEUE_ADMIN.

import { RowGroup } from "@/components/common/form-rows";
import { AnnotatedSection } from "@/components/common/settings-layout";
import { SkeletonRows } from "@/components/common/skeletons";
import { useServerResource } from "@/hooks/use-server-resource";
import { useLocale } from "@/lib/i18n";
import { getQueueSettings, type QueueSettings, updateQueueSettings } from "@/lib/queue";
import { SettingsLoadState } from "./settings-load-state";
import { TimingField } from "./timing-field";
import { useSettingsDraft } from "./use-settings-draft";

const PRE_CALL_RANGE = { min: 0, max: 240 };
const CALLED_TOO_LONG_RANGE = { min: 1, max: 240 };

/** Null while a field is empty or out of range. */
interface Draft {
  preCallMinutes: number | null;
  calledTooLongMinutes: number | null;
}

export function useJudgingAlerts(enabled: boolean) {
  const resource = useServerResource(["queue-settings"], getQueueSettings, { enabled });

  return useSettingsDraft<QueueSettings, Draft>({
    resource,
    toDraft: (settings) => ({
      preCallMinutes: settings.pre_call_notification_eta_minutes,
      calledTooLongMinutes: settings.called_too_long_threshold_minutes,
    }),
    isSame: (a, b) =>
      a.preCallMinutes === b.preCallMinutes && a.calledTooLongMinutes === b.calledTooLongMinutes,
    isInvalid: (draft) => draft.preCallMinutes === null || draft.calledTooLongMinutes === null,
    write: (draft) =>
      updateQueueSettings({
        preCallNotificationEtaMinutes: draft.preCallMinutes ?? undefined,
        calledTooLongThresholdMinutes: draft.calledTooLongMinutes ?? undefined,
      }),
    titleKey: "judgingAlertsTitle",
    saveErrorKey: "couldNotSaveJudgingAlerts",
  });
}

export function JudgingAlertsSection({ state }: { state: ReturnType<typeof useJudgingAlerts> }) {
  const { t } = useLocale();
  const { draft, update } = state;
  return (
    <AnnotatedSection title={t("judgingAlertsTitle")}>
      {draft ? (
        <RowGroup>
          <TimingField
            id="judging-pre-call"
            label={t("judgingPreCallMinutes")}
            value={draft.preCallMinutes}
            {...PRE_CALL_RANGE}
            onChange={(preCallMinutes) => update((current) => ({ ...current, preCallMinutes }))}
          />
          <TimingField
            id="judging-called-too-long"
            label={t("judgingCalledTooLongMinutes")}
            value={draft.calledTooLongMinutes}
            {...CALLED_TOO_LONG_RANGE}
            onChange={(calledTooLongMinutes) =>
              update((current) => ({ ...current, calledTooLongMinutes }))
            }
          />
        </RowGroup>
      ) : (
        <SettingsLoadState
          error={state.error}
          errorKey="couldNotLoadJudgingAlerts"
          onRetry={state.reload}
        >
          <SkeletonRows rows={2} compact />
        </SettingsLoadState>
      )}
    </AnnotatedSection>
  );
}
