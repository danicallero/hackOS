"use client";

// H20, H30

import { DateTimeInput } from "@/components/common/datetime-input";
import { FieldRow, RowGroup } from "@/components/common/form-rows";
import { AnnotatedSection } from "@/components/common/settings-layout";
import { SkeletonRows } from "@/components/common/skeletons";
import { useServerResource } from "@/hooks/use-server-resource";
import { fromLocalInputValue, toLocalInputValue } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { getQueueSettings, type QueueSettings, updateQueueSettings } from "@/lib/queue";
import { SettingsLoadState } from "./settings-load-state";
import { TimingField } from "./timing-field";
import { useSettingsDraft } from "./use-settings-draft";

const REST_RANGE = { min: 0, max: 60 };
const WISH_ID = "judging-wish-opens";

interface JudgingDraft {
  minutes: number | null;
  /** The event's wall clock, "" while teams can choose from the start. */
  wishOpens: string;
}

export function useJudgingRest({
  enabled,
  timezone,
  judgingStartsAt,
}: {
  enabled: boolean;
  timezone: string;
  /** The event's wall clock, as edited in the same form. */
  judgingStartsAt: string;
}) {
  const resource = useServerResource(["queue-settings"], getQueueSettings, { enabled });
  const opensTooLate = (draft: JudgingDraft) =>
    draft.wishOpens !== "" && judgingStartsAt !== "" && draft.wishOpens >= judgingStartsAt;
  const state = useSettingsDraft<QueueSettings, JudgingDraft>({
    resource,
    toDraft: (settings) => ({
      minutes: settings.handoff_buffer_minutes,
      wishOpens: toLocalInputValue(settings.wish_opens_at, timezone),
    }),
    isSame: (a, b) => a.minutes === b.minutes && a.wishOpens === b.wishOpens,
    isInvalid: (draft) => draft.minutes === null || opensTooLate(draft),
    // Only what changed: a rest stored above the range is left alone.
    write: ({ minutes, wishOpens }) =>
      updateQueueSettings({
        ...(minutes !== null && minutes !== resource.data?.handoff_buffer_minutes
          ? { handoffBufferMinutes: minutes }
          : {}),
        ...(wishOpens !== toLocalInputValue(resource.data?.wish_opens_at ?? null, timezone)
          ? { wishOpensAt: fromLocalInputValue(wishOpens, timezone) }
          : {}),
      }),
    titleKey: "judgingTabLabel",
    saveErrorKey: "couldNotSaveJudgingRest",
  });
  return { ...state, opensTooLate: state.draft !== null && opensTooLate(state.draft) };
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
            onChange={(minutes) => update((current) => ({ ...current, minutes }))}
          />
          <FieldRow
            id={WISH_ID}
            label={t("judgingWishOpensAt")}
            hint={t("judgingWishOpensAtHint")}
            error={state.opensTooLate ? t("apiError_judging_wish_opens_too_late") : undefined}
          >
            <DateTimeInput
              id={WISH_ID}
              value={draft.wishOpens}
              onChange={(wishOpens) => update((current) => ({ ...current, wishOpens }))}
            />
          </FieldRow>
        </RowGroup>
      ) : (
        <SettingsLoadState
          error={state.error}
          errorKey="couldNotLoadJudgingRest"
          onRetry={state.reload}
        >
          <SkeletonRows rows={2} compact />
        </SettingsLoadState>
      )}
    </AnnotatedSection>
  );
}
