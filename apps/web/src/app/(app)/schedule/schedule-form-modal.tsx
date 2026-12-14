"use client";

// Shared schedule item create/edit modal (H48/H59) — used by the Manage
// Schedule table (/schedule; click an item's title/description cell to open
// it here for a full edit, including moving an item to a different day via
// its full Starts date).

import { isMealActivityKind } from "@hackos/shared/activity-kinds";
import {
  prepareScheduleSubmission,
  type ScheduleAudience,
  scheduleItemToForm as sharedScheduleItemToForm,
} from "@hackos/shared/schedule-form";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/csr/CalendarDots";
import { useEffect, useRef, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { DateTimeInput } from "@/components/common/datetime-input";
import { MultiSelect } from "@/components/common/multi-select";
import { PublicationControls } from "@/components/common/publication-controls";
import { RsvpAudienceSelect } from "@/components/common/rsvp-audience-select";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SubmitButton } from "@/components/common/submit-button";
import {
  CateringSettingsPanel,
  type RsvpSaveController,
} from "@/components/onboarding/catering-settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAudienceRoles } from "@/hooks/use-audience-roles";
import { apiErrorText } from "@/lib/api-error-text";
import { fromDatetimeLocal, toDatetimeLocal } from "@/lib/datetime";
import { type Translate, useLocale } from "@/lib/i18n";
import {
  logisticsApi,
  type PublicScheduleItem,
  type ScheduleInput,
  type ScheduleSpeaker,
  type ScheduleTranslations,
} from "@/lib/logistics";
import type { RsvpKind } from "@/lib/rsvp";
import { sponsorSlotsApi } from "@/lib/sponsor-slots";
import { toast } from "@/lib/toast";
import type { Language } from "@/lib/types";
import { LANGUAGES, ScheduleContentSection } from "./schedule-content-section";
import { CoordinatorField, type PendingOwner } from "./schedule-coordinator-field";
import { Field, FormSection, SwitchRow } from "./schedule-form-section";
import { ScheduleLinksFields } from "./schedule-links-fields";
import { SponsorshipSection, sponsorMode, useSlotAssignment } from "./schedule-sponsorship-section";

export { pendingOwnerToInput } from "./schedule-coordinator-field";

export const EMPTY_SCHEDULE_FORM: ScheduleInput = {
  title: "",
  description: "",
  location: "",
  type: "activity",
  requiresScan: false,
  startsAt: "",
  endsAt: "",
  visibility: "hidden",
  publishAt: null,
  // No audience means everyone (H59).
  audiences: [],
  liveActivityAudience: false,
  contactNote: "",
  notes: "",
};

/**
 * H50 extension: `title`/`description` always resolve into the *viewer's*
 * own language, not the item's stored primary — editing an item authored in
 * another language shows/edits that viewer's translation (blank if none
 * exists yet), never a foreign-language value under a mismatched label.
 * Saving re-anchors primary_language to the editor's language server-side
 * (see updateScheduleItem's reanchorPrimaryLanguage).
 */
export function scheduleItemToForm(
  item: PublicScheduleItem,
  accountLanguage: Language,
): ScheduleInput {
  const form = sharedScheduleItemToForm(item, accountLanguage);
  return {
    ...form,
    speakerUserIds: (item.speakers ?? []).map((s) => s.userId),
    enterpriseIds: (item.enterprises ?? []).map((e) => e.id),
    description: form.description ?? "",
    location: form.location ?? "",
    contactNote: form.contactNote ?? "",
    notes: form.notes ?? "",
    startsAt: toDatetimeLocal(form.startsAt),
    endsAt: toDatetimeLocal(form.endsAt),
    publishAt: toDatetimeLocal(form.publishAt),
  };
}

export function scheduleDuplicateForm(
  item: PublicScheduleItem,
  accountLanguage: Language,
  t: Translate,
): ScheduleInput {
  const form = scheduleItemToForm(item, accountLanguage);
  return {
    ...form,
    title: form.title ? t("scheduleCopyTitle", { title: form.title }) : form.title,
    // A duplicated item should not unexpectedly appear on the public agenda.
    visibility: "hidden",
    publishAt: null,
  };
}

export function cleanScheduleForm(form: ScheduleInput): ScheduleInput {
  return {
    title: form.title.trim(),
    ...(form.titleLanguage ? { titleLanguage: form.titleLanguage } : {}),
    description: form.description?.trim() || null,
    location: form.location?.trim() || null,
    type: form.type?.trim() || null,
    requiresScan: isMealActivityKind(form.type) || form.requiresScan === true,
    startsAt: fromDatetimeLocal(form.startsAt) ?? form.startsAt,
    endsAt: fromDatetimeLocal(form.endsAt) ?? form.endsAt,
    visibility: form.visibility,
    publishAt: form.publishAt ? fromDatetimeLocal(form.publishAt) : null,
    audiences: form.audiences ?? [],
    liveActivityAudience: form.liveActivityAudience === true,
    contactNote: form.contactNote?.trim() || null,
    notes: form.notes?.trim() || null,
    speakerUserIds: form.speakerUserIds ?? [],
    enterpriseIds: form.enterpriseIds ?? [],
    guestSpeakers: form.guestSpeakers ?? [],
    sponsorSlot: !isMealActivityKind(form.type) && form.sponsorSlot === true,
    sponsorReference: form.sponsorReference === true && form.sponsorSlot !== true,
  };
}

function sameValue(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

/** Merge a live server snapshot into the schedule editor without replacing fields edited locally. */
function mergeScheduleRefresh(
  current: ScheduleInput,
  previous: ScheduleInput,
  next: ScheduleInput,
): ScheduleInput {
  const merged = { ...next };
  for (const key of Object.keys(previous) as Array<keyof ScheduleInput>) {
    if (!sameValue(current[key], previous[key])) {
      Object.assign(merged, { [key]: current[key] });
    }
  }
  return merged;
}

/** Preserve edited translation fields while accepting untouched values from a live snapshot. */
export function mergeScheduleTranslationsRefresh(
  current: ScheduleTranslations,
  previous: ScheduleTranslations,
  next: ScheduleTranslations,
): ScheduleTranslations {
  const merged: ScheduleTranslations = { ...next };
  for (const language of LANGUAGES) {
    const currentLocale = current[language] ?? {};
    const previousLocale = previous[language] ?? {};
    const nextLocale = { ...(merged[language] ?? {}) };
    for (const field of ["title", "description"] as const) {
      if (!sameValue(currentLocale[field], previousLocale[field])) {
        if (field === "title") nextLocale.title = currentLocale.title;
        else nextLocale.description = currentLocale.description;
      }
    }
    if (Object.keys(nextLocale).length > 0) merged[language] = nextLocale;
    else delete merged[language];
  }
  return merged;
}

export function ScheduleFormModal({
  open,
  onOpenChange,
  title,
  initial,
  initialTranslations,
  initialSpeakers = [],
  onSubmit,
  scheduleId,
  claim = null,
  onAssigned,
  confirmTimeChange = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  initial: ScheduleInput;
  /**
   * Present only when editing an existing item — same reason as scheduleId
   * below. Already resolved into the *viewer's* language by
   * scheduleItemToTranslations (H50 extension): editing an item authored in
   * another language, this includes that original language as a normal
   * translation entry.
   */
  initialTranslations?: ScheduleTranslations;
  /** Display data for the item's current speakers (ids live in `initial`). */
  initialSpeakers?: ScheduleSpeaker[];
  /**
   * `pendingOwners` is only populated in create mode (no `scheduleId` yet)
   * — the caller is responsible for assigning them to the newly created item
   * (H59: the responsible-person picker needs to work before the row exists).
   * The resolved id lets the modal persist any staged translations right
   * after creation.
   */
  onSubmit: (
    values: ScheduleInput,
    pendingOwners: PendingOwner[],
    rsvp?: { enabled: true; kinds: RsvpKind[]; roleIds: number[] },
  ) => Promise<{ id: number }>;
  /** Present only when editing an existing item — owner assignment needs a real id. */
  scheduleId?: number;
  /** H68: the company holding this slot. */
  claim?: { id: number; name: string } | null;
  /** H68: called after the slot changes hands, which happens after `onSubmit`. */
  onAssigned?: () => void;
  confirmTimeChange?: boolean;
}) {
  const { t, language: accountLanguage } = useLocale();
  const [values, setValues] = useState(initial);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState<"retime" | "release" | null>(null);
  const [scheduledPublish, setScheduledPublish] = useState(Boolean(initial.publishAt));
  const [pendingOwners, setPendingOwners] = useState<PendingOwner[]>([]);
  // Create mode only: mark the activity as asking attendance before it exists.
  const [rsvpEnabled, setRsvpEnabled] = useState(false);
  const [rsvpRoleIds, setRsvpRoleIds] = useState<number[]>([]);
  // Edit mode: the embedded RSVP editor saves together with the item.
  const [rsvpController, setRsvpController] = useState<RsvpSaveController | null>(null);
  // H50 extension: staged locally so translations can be filled in before
  // the item even exists — persisted right after create/update below.
  const [translations, setTranslations] = useState<ScheduleTranslations>(initialTranslations ?? {});
  const [writingLanguage, setWritingLanguage] = useState<Language>(accountLanguage);
  const assignment = useSlotAssignment(
    initial.sponsorSlot === true ? scheduleId : undefined,
    claim,
  );
  const previousInitialRef = useRef({
    scheduleId,
    initial,
    translations: initialTranslations ?? {},
  });

  useEffect(() => {
    const previous = previousInitialRef.current;
    const nextTranslations = initialTranslations ?? {};
    if (previous.scheduleId !== scheduleId) {
      // Switching records resets the editor to that record's server snapshot.
      setValues(initial);
      setWritingLanguage(accountLanguage);
      setScheduledPublish(Boolean(initial.publishAt));
      setPendingOwners([]);
      setRsvpEnabled(false);
      setRsvpRoleIds([]);
      setTranslations(nextTranslations);
    } else if (
      !sameValue(previous.initial, initial) ||
      !sameValue(previous.translations, nextTranslations)
    ) {
      // Live refresh updates untouched fields while preserving local edits.
      setValues((current) => mergeScheduleRefresh(current, previous.initial, initial));
      setTranslations((current) =>
        mergeScheduleTranslationsRefresh(current, previous.translations, nextTranslations),
      );
      setScheduledPublish((current) =>
        current !== Boolean(previous.initial.publishAt) ? current : Boolean(initial.publishAt),
      );
    }
    previousInitialRef.current = {
      scheduleId,
      initial,
      translations: nextTranslations,
    };
  }, [initial, initialTranslations, scheduleId, accountLanguage]);

  async function submit(confirmed: ReadonlySet<"retime" | "release"> = new Set()) {
    const assigning = sponsorMode(values) === "slot" && assignment.dirty;
    if (
      !confirmed.has("retime") &&
      confirmTimeChange &&
      values.visibility !== "hidden" &&
      (values.startsAt !== initial.startsAt || values.endsAt !== initial.endsAt)
    ) {
      setConfirming("retime");
      return;
    }
    if (!confirmed.has("release") && assigning && assignment.takesSlotAway) {
      setConfirming("release");
      return;
    }
    const prepared = prepareScheduleSubmission(values, translations);
    if (!prepared) return;
    setPending(true);
    try {
      const rsvp =
        !scheduleId && rsvpEnabled
          ? ({ enabled: true, kinds: [] as RsvpKind[], roleIds: rsvpRoleIds } as const)
          : undefined;
      const result = rsvp
        ? await onSubmit(prepared.values, pendingOwners, rsvp)
        : await onSubmit(prepared.values, pendingOwners);
      if (Object.keys(prepared.translations).length > 0) {
        await logisticsApi.saveScheduleTranslations(result.id, prepared.translations);
      }
      if (rsvpController?.dirty) {
        try {
          await rsvpController.save();
        } catch (err) {
          toast.error(
            apiErrorText(err, t, t("couldNotSaveRsvpSettings")),
            t("toastSaveRsvpSettings"),
          );
        }
      }
      // Last: placing an activity rewrites the item, so the form's own content goes in first.
      if (scheduleId && assigning) {
        try {
          await sponsorSlotsApi.assignAsStaff(scheduleId, {
            enterpriseId: assignment.enterpriseId,
            activityId: assignment.activityId,
          });
          onAssigned?.();
        } catch (err) {
          toast.error(apiErrorText(err, t, t("couldNotAssignSlot")), t("toastAssignSlot"));
        }
      }
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotSaveScheduleItem")), t("toastSaveActivity"));
    } finally {
      setPending(false);
    }
  }

  // One language is enough: the title may live in any of the three.
  const hasAnyTitle =
    values.title.trim() !== "" ||
    Object.values(translations).some((translation) => translation?.title?.trim());
  const isMeal = isMealActivityKind(values.type);
  const rsvpInvalid = (rsvpEnabled && rsvpRoleIds.length === 0) || rsvpController?.invalid === true;
  const audienceRoles = useAudienceRoles();

  return (
    <SidePanelEditor
      size="wide"
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      icon={CalendarDotsIcon}
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            {t("cancel")}
          </Button>
          <SubmitButton
            pending={pending}
            onClick={() => void submit()}
            disabled={!hasAnyTitle || !values.startsAt || !values.endsAt || rsvpInvalid}
          >
            {t("save")}
          </SubmitButton>
        </>
      }
    >
      <div className="space-y-6">
        <ScheduleContentSection
          values={values}
          setValues={setValues}
          translations={translations}
          setTranslations={setTranslations}
          writingLanguage={writingLanguage}
          setWritingLanguage={setWritingLanguage}
        />

        <FormSection title={t("scheduleSectionWhen")}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="schedule-starts" label={t("colStarts")} className="min-w-0">
              <DateTimeInput
                id="schedule-starts"
                value={values.startsAt}
                onChange={(startsAt) => setValues((v) => ({ ...v, startsAt }))}
              />
            </Field>
            <Field id="schedule-ends" label={t("endsLabel")} className="min-w-0">
              <DateTimeInput
                id="schedule-ends"
                value={values.endsAt}
                onChange={(endsAt) => setValues((v) => ({ ...v, endsAt }))}
              />
            </Field>
          </div>
          <Field id="schedule-location" label={t("locationLabel")}>
            <Input
              id="schedule-location"
              value={values.location ?? ""}
              onChange={(e) => setValues((v) => ({ ...v, location: e.target.value }))}
              placeholder={t("mainHallPlaceholder")}
            />
          </Field>
        </FormSection>

        <FormSection title={t("scheduleSectionPeople")}>
          <ScheduleLinksFields
            speakerUserIds={values.speakerUserIds ?? []}
            guestSpeakers={values.guestSpeakers ?? []}
            enterpriseIds={values.enterpriseIds ?? []}
            initialSpeakers={initialSpeakers}
            onChange={(next) => setValues((v) => ({ ...v, ...next }))}
          />
          <CoordinatorField
            scheduleId={scheduleId}
            pending={pendingOwners}
            onPendingChange={setPendingOwners}
          />
          <Field id="schedule-contact-note" label={t("contactNoteLabel")}>
            <Input
              id="schedule-contact-note"
              value={values.contactNote ?? ""}
              onChange={(e) => setValues((v) => ({ ...v, contactNote: e.target.value }))}
              placeholder={t("contactNotePlaceholder")}
            />
          </Field>
        </FormSection>

        <FormSection title={t("scheduleSectionVisibility")}>
          <PublicationControls
            id="schedule-publication"
            visibility={values.visibility}
            hiddenValue="hidden"
            publishedValue="shown"
            hiddenLabel={t("hiddenOption")}
            publishedLabel={t("shownOption")}
            visibilityLabel={t("colVisibility")}
            scheduleLabel={t("schedulePublicationLabel")}
            publishAtLabel={t("publishAtLabel")}
            scheduled={scheduledPublish}
            publishAt={values.publishAt ?? ""}
            onVisibilityChange={(visibility) => {
              setValues((v) => ({
                ...v,
                visibility,
                publishAt: visibility === "shown" ? null : v.publishAt,
              }));
              if (visibility === "shown") setScheduledPublish(false);
            }}
            onScheduledChange={(scheduled) => {
              setScheduledPublish(scheduled);
              setValues((v) => ({
                ...v,
                publishAt: scheduled ? toDatetimeLocal(new Date().toISOString()) : null,
              }));
            }}
            onPublishAtChange={(publishAt) =>
              setValues((v) => ({ ...v, publishAt: publishAt || null }))
            }
          />
          <Field id="schedule-audiences" label={t("audienceLabel")}>
            <MultiSelect
              id="schedule-audiences"
              inDialog
              options={audienceRoles.roles.map((role) => ({
                value: `role:${role.id}`,
                label: role.name,
              }))}
              value={values.audiences ?? []}
              onChange={(next) =>
                setValues((v) => ({ ...v, audiences: next as ScheduleAudience[] }))
              }
              placeholder={t("audienceEveryone")}
            />
          </Field>
          <SwitchRow
            id="live-activity-audience"
            label={t("liveActivityAudienceLabel")}
            checked={values.liveActivityAudience === true}
            onCheckedChange={(liveActivityAudience) =>
              setValues((v) => ({ ...v, liveActivityAudience }))
            }
          />
        </FormSection>

        <SponsorshipSection values={values} setValues={setValues} assignment={assignment} />

        <FormSection title={t("scheduleSectionAttendance")}>
          <SwitchRow
            id="requires-scan"
            label={`${t("registrableByScanner")}${isMeal ? t("mealsAlwaysRegistrable") : ""}`}
            checked={isMeal || values.requiresScan === true}
            disabled={isMeal}
            onCheckedChange={(requiresScan) => setValues((v) => ({ ...v, requiresScan }))}
          />
          {scheduleId ? (
            <CateringSettingsPanel scheduleId={scheduleId} onController={setRsvpController} />
          ) : (
            <>
              <SwitchRow
                id="schedule-rsvp-enabled"
                label={t("rsvpEnabled")}
                checked={rsvpEnabled}
                onCheckedChange={(enabled) => {
                  setRsvpEnabled(enabled);
                  if (!enabled) setRsvpRoleIds([]);
                }}
              />
              {rsvpEnabled && (
                <>
                  <fieldset className="space-y-2">
                    <legend className="text-sm font-medium">{t("rsvpAudience")}</legend>
                    <RsvpAudienceSelect
                      id="schedule-rsvp-audience"
                      value={rsvpRoleIds}
                      onChange={setRsvpRoleIds}
                      inDialog
                    />
                    {isMeal && (
                      <p className="text-muted-foreground text-xs">
                        {t("rsvpMealsNoParticipants")}
                      </p>
                    )}
                  </fieldset>
                  {rsvpInvalid && (
                    <p className="text-destructive text-sm">{t("rsvpKindsRequired")}</p>
                  )}
                </>
              )}
            </>
          )}
        </FormSection>

        <div className="border-t pt-5">
          <Field id="schedule-notes" label={t("internalNotesLabel")}>
            <Textarea
              id="schedule-notes"
              value={values.notes ?? ""}
              onChange={(e) => setValues((v) => ({ ...v, notes: e.target.value }))}
              placeholder={t("notesPlaceholder")}
            />
          </Field>
        </div>
      </div>
      {confirming === "retime" && (
        <AlertModal
          open
          title={t("scheduleCalendarConfirmTitle")}
          description={t("scheduleCalendarConfirmDescription")}
          cancelLabel={t("cancel")}
          confirmLabel={t("scheduleCalendarConfirm")}
          onOpenChange={() => setConfirming(null)}
          onConfirm={() => {
            setConfirming(null);
            void submit(new Set(["retime"]));
          }}
        />
      )}
      {confirming === "release" && (
        <AlertModal
          open
          title={t(assignment.enterpriseId === null ? "slotReleaseTitle" : "slotReassignTitle")}
          description={
            assignment.enterpriseId === null
              ? t("slotReleaseConsequence")
              : t("slotReassignConsequence", { name: claim?.name ?? "" })
          }
          cancelLabel={t("cancel")}
          confirmLabel={t(assignment.enterpriseId === null ? "slotRelease" : "slotReassign")}
          destructive
          onOpenChange={() => setConfirming(null)}
          onConfirm={() => {
            setConfirming(null);
            void submit(new Set(["retime", "release"]));
          }}
        />
      )}
    </SidePanelEditor>
  );
}
