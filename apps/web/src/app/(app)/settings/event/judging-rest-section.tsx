"use client";

// H30

import { RowGroup } from "@/components/common/form-rows";
import { AnnotatedSection } from "@/components/common/settings-layout";
import { SkeletonRows } from "@/components/common/skeletons";
import { useServerResource } from "@/hooks/use-server-resource";
import { useLocale } from "@/lib/i18n";
import { getQueueSettings, type QueueSettings, updateQueueSettings } from "@/lib/queue";
import { SettingsLoadState } from "./settings-load-state";
import { TimingField } from "./timing-field";
import { useSettingsDraft } from "./use-settings-draft";

const REST_RANGE = { min: 0, max: 60 };

export function useJudgingRest(enabled: boolean) {
  const resource = useServerResource(["queue-settings"], getQueueSettings, { enabled });
  return useSettingsDraft<QueueSettings, { minutes: number | null }>({
    resource,
    toDraft: (settings) => ({ minutes: settings.handoff_buffer_minutes }),
    isSame: (a, b) => a.minutes === b.minutes,
    isInvalid: (draft) => draft.minutes === null,
    write: (draft) => updateQueueSettings({ handoffBufferMinutes: draft.minutes ?? undefined }),
    titleKey: "judgingRestMinutes",
    saveErrorKey: "couldNotSaveJudgingRest",
  });
}

export function JudgingRestSection({ state }: { state: ReturnType<typeof useJudgingRest> }) {
  const { t } = useLocale();
  const { draft, update } = state;
  return (
    <AnnotatedSection title={t("judgingTabLabel")}>
      {draft ? (
        <RowGroup>
          <TimingField
            id="judging-rest"
            label={t("judgingRestMinutes")}
            hint={t("judgingRestHint")}
            value={draft.minutes}
            {...REST_RANGE}
            onChange={(minutes) => update(() => ({ minutes }))}
          />
        </RowGroup>
      ) : (
        <SettingsLoadState
          error={state.error}
          errorKey="couldNotLoadJudgingRest"
          onRetry={state.reload}
        >
          <SkeletonRows rows={1} compact />
        </SettingsLoadState>
      )}
    </AnnotatedSection>
  );
}
