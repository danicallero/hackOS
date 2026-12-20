"use client";

import { isMealActivityKind } from "@hackos/shared/activity-kinds";
import { BuildingsIcon } from "@phosphor-icons/react/dist/csr/Buildings";
import { MicrophoneIcon } from "@phosphor-icons/react/dist/csr/Microphone";
import { type Dispatch, type SetStateAction, useCallback, useEffect, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import { BARE_FIELD, ChoiceRow, Row, RowGroup } from "@/components/common/form-rows";
import { Label } from "@/components/ui/label";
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
import { type AssignmentCompany, type SlotContent, sponsorSlotsApi } from "@/lib/sponsor-slots";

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
  const [emptyContent, setEmptyContent] = useState<SlotContent | null>(null);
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
      setEmptyContent(result.emptyContent ?? null);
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
    savedActivity,
    emptyContent,
    dirty: enterpriseId !== savedHolder || activityId !== savedActivity,
    takesSlotAway: savedHolder !== null && enterpriseId !== savedHolder,
    chooseCompany: (next: number | null) =>
      setDraft(next === savedHolder ? {} : { enterpriseId: next }),
    chooseActivity: (next: number | null) => setDraft((d) => ({ ...d, activityId: next })),
  };
}

/** Taking a slot from the company that holds it asks first. */
export function ConfirmSlotTakeaway({
  open,
  assignment,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  assignment: Pick<ReturnType<typeof useSlotAssignment>, "enterpriseId" | "claim">;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useLocale();
  const releasing = assignment.enterpriseId === null;
  return (
    <AlertModal
      open={open}
      title={t(releasing ? "slotReleaseTitle" : "slotReassignTitle")}
      description={
        releasing
          ? t("slotReleaseConsequence")
          : t("slotReassignConsequence", { name: assignment.claim?.name ?? "" })
      }
      cancelLabel={t("cancel")}
      confirmLabel={t(releasing ? "slotRelease" : "slotReassign")}
      destructive
      onOpenChange={onCancel}
      onConfirm={onConfirm}
    />
  );
}

export function SponsorshipFields({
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

  const modes = [
    ["none", t("sponsorModeNone"), t("sponsorModeNoneHint")],
    ["slot", t("sponsorModeSlot"), t("sponsorModeSlotHint")],
    ["reference", t("sponsorModeReference"), t("sponsorModeReferenceHint")],
  ] as const;

  return (
    <>
      <RowGroup>
        <fieldset className="contents">
          <legend className="sr-only">{t("scheduleSectionSponsorship")}</legend>
          {modes.map(([option, label, hint]) => (
            <ChoiceRow
              key={option}
              id={`schedule-sponsor-mode-${option}`}
              type="radio"
              name="schedule-sponsor-mode"
              label={label}
              hint={hint}
              checked={mode === option}
              // A held slot has to be freed, and saved, before it can stop being one.
              disabled={
                assignment.claim !== null || (option === "slot" && isMealActivityKind(values.type))
              }
              onChange={() =>
                setValues((v) => ({
                  ...v,
                  sponsorSlot: option === "slot",
                  sponsorReference: option === "reference",
                }))
              }
            />
          ))}
        </fieldset>
      </RowGroup>
      {assignment.claim !== null && (
        <p className="px-4 text-muted-foreground text-sm">{t("slotModeLocked")}</p>
      )}
      {mode === "reference" && hiddenFromCompanies && (
        <p className="px-4 text-muted-foreground text-sm">{t("sponsorReferenceHidden")}</p>
      )}
      {mode === "slot" &&
        (assignment.available ? (
          <SlotAssignment assignment={assignment} />
        ) : (
          <p className="px-4 text-muted-foreground text-sm">{t("slotAssignAfterSave")}</p>
        ))}
    </>
  );
}

export function SlotAssignment({
  assignment,
}: {
  assignment: ReturnType<typeof useSlotAssignment>;
}) {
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
    <>
      {assignment.error && (
        <ContextualError message={assignment.error} onRetry={() => void assignment.reload()} />
      )}
      <RowGroup>
        <Row icon={BuildingsIcon} className="justify-between">
          <Label htmlFor="schedule-slot-company" className="shrink-0 font-normal">
            {t("slotCompanyLabel")}
          </Label>
          <Select
            value={enterpriseId === null ? "free" : String(enterpriseId)}
            disabled={companies === null}
            onValueChange={(next) =>
              assignment.chooseCompany(next === "free" ? null : Number(next))
            }
          >
            <SelectTrigger id="schedule-slot-company" className={`${BARE_FIELD} min-w-0`}>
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
        </Row>
        {enterpriseId !== null && (
          <Row icon={MicrophoneIcon} className="justify-between">
            <Label htmlFor="schedule-slot-activity" className="shrink-0 font-normal">
              {t("slotActivityLabel")}
            </Label>
            <Select
              value={activityId === null ? "none" : String(activityId)}
              disabled={companies === null}
              onValueChange={(next) =>
                assignment.chooseActivity(next === "none" ? null : Number(next))
              }
            >
              <SelectTrigger id="schedule-slot-activity" className={`${BARE_FIELD} min-w-0`}>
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
          </Row>
        )}
      </RowGroup>
    </>
  );
}
