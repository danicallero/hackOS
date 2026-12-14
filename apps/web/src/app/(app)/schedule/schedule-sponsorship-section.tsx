"use client";

import { isMealActivityKind } from "@hackos/shared/activity-kinds";
import { type Dispatch, type SetStateAction, useCallback, useEffect, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import type { ScheduleInput } from "@/lib/logistics";
import { type AssignmentCompany, sponsorSlotsApi } from "@/lib/sponsor-slots";
import { Field, FormSection } from "./schedule-form-section";

export type SponsorMode = "none" | "slot" | "reference";

export function sponsorMode(values: ScheduleInput): SponsorMode {
  if (values.sponsorSlot === true && !isMealActivityKind(values.type)) return "slot";
  return values.sponsorReference === true ? "reference" : "none";
}

/**
 * H68: who the organisation gives the slot to, staged until the editor's Save.
 * An untouched field follows what the server says.
 */
export function useSlotAssignment(
  slotId: number | undefined,
  claim: { id: number; name: string } | null,
) {
  const { t } = useLocale();
  const [companies, setCompanies] = useState<AssignmentCompany[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ enterpriseId?: number | null; activityId?: number | null }>(
    {},
  );
  const savedHolder = claim?.id ?? null;

  const load = useCallback(async () => {
    if (slotId === undefined) return;
    try {
      const result = await sponsorSlotsApi.assignmentOptions(slotId);
      setCompanies(result.companies);
      setError(null);
    } catch (err) {
      setError(apiErrorText(err, t, t("couldNotLoadAssignment")));
    }
  }, [slotId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const savedActivity =
    companies
      ?.find((company) => company.id === savedHolder)
      ?.activities.find((activity) => activity.scheduleId === slotId)?.id ?? null;
  const enterpriseId = draft.enterpriseId === undefined ? savedHolder : draft.enterpriseId;
  const activityId =
    draft.activityId !== undefined
      ? draft.activityId
      : enterpriseId === savedHolder
        ? savedActivity
        : null;

  return {
    available: slotId !== undefined,
    claim,
    companies,
    error,
    reload: load,
    enterpriseId,
    activityId,
    dirty: enterpriseId !== savedHolder || activityId !== savedActivity,
    takesSlotAway: savedHolder !== null && enterpriseId !== savedHolder,
    chooseCompany: (next: number | null) =>
      setDraft(next === savedHolder ? {} : { enterpriseId: next }),
    chooseActivity: (next: number | null) => setDraft((d) => ({ ...d, activityId: next })),
  };
}

export function SponsorshipSection({
  values,
  setValues,
  assignment,
}: {
  values: ScheduleInput;
  setValues: Dispatch<SetStateAction<ScheduleInput>>;
  assignment: ReturnType<typeof useSlotAssignment>;
}) {
  const { t } = useLocale();
  const mode = sponsorMode(values);
  const hiddenFromCompanies = values.visibility === "hidden" || (values.audiences?.length ?? 0) > 0;

  return (
    <FormSection title={t("scheduleSectionSponsorship")}>
      <div className="space-y-2">
        <Select
          value={mode}
          // A held slot has to be freed, and saved, before it can stop being one.
          disabled={assignment.claim !== null}
          onValueChange={(next) =>
            setValues((v) => ({
              ...v,
              sponsorSlot: next === "slot",
              sponsorReference: next === "reference",
            }))
          }
        >
          <SelectTrigger
            id="schedule-sponsor-mode"
            aria-label={t("scheduleSectionSponsorship")}
            className="w-full"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">{t("sponsorModeNone")}</SelectItem>
            <SelectItem value="slot" disabled={isMealActivityKind(values.type)}>
              {t("sponsorModeSlot")}
            </SelectItem>
            <SelectItem value="reference">{t("sponsorModeReference")}</SelectItem>
          </SelectContent>
        </Select>
        {assignment.claim !== null && (
          <p className="text-muted-foreground text-sm">{t("slotModeLocked")}</p>
        )}
        {mode === "reference" && hiddenFromCompanies && (
          <p className="text-muted-foreground text-sm">{t("sponsorReferenceHidden")}</p>
        )}
      </div>
      {mode === "slot" &&
        (assignment.available ? (
          <SlotAssignment assignment={assignment} />
        ) : (
          <p className="text-muted-foreground text-sm">{t("slotAssignAfterSave")}</p>
        ))}
    </FormSection>
  );
}

function SlotAssignment({ assignment }: { assignment: ReturnType<typeof useSlotAssignment> }) {
  const { t } = useLocale();
  const { claim, companies, enterpriseId, activityId } = assignment;
  // The holder stays selectable and named while the options load, or if it is no longer listed.
  const options = companies ?? [];
  const listed =
    claim && !options.some((company) => company.id === claim.id)
      ? [{ ...claim, activities: [] }, ...options]
      : options;
  const activities = listed.find((company) => company.id === enterpriseId)?.activities ?? [];

  return (
    <div className="space-y-4">
      {assignment.error && (
        <ContextualError message={assignment.error} onRetry={() => void assignment.reload()} />
      )}
      <Field id="schedule-slot-company" label={t("slotCompanyLabel")}>
        <Select
          value={enterpriseId === null ? "free" : String(enterpriseId)}
          disabled={companies === null}
          onValueChange={(next) => assignment.chooseCompany(next === "free" ? null : Number(next))}
        >
          <SelectTrigger id="schedule-slot-company" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="free">{t("slotUnclaimed")}</SelectItem>
            {listed.map((company) => (
              <SelectItem key={company.id} value={String(company.id)}>
                {company.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      {enterpriseId !== null && (
        <Field id="schedule-slot-activity" label={t("slotActivityLabel")}>
          <Select
            value={activityId === null ? "none" : String(activityId)}
            disabled={companies === null}
            onValueChange={(next) =>
              assignment.chooseActivity(next === "none" ? null : Number(next))
            }
          >
            <SelectTrigger id="schedule-slot-activity" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{t("sponsorSlotPending")}</SelectItem>
              {activities.map((activity) => (
                <SelectItem key={activity.id} value={String(activity.id)}>
                  {activity.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      )}
    </div>
  );
}
