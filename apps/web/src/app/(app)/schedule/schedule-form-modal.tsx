"use client";

// Shared schedule item create/edit modal (H48/H59) — used by the Manage
// Schedule table (/schedule; click an item's title/description cell to open
// it here for a full edit, including moving an item to a different day via
// its full Starts date).

import { ACTIVITY_KINDS, isMealActivityKind } from "@hackos/shared/activity-kinds";
import { scheduleTypeLabel } from "@hackos/shared/display-labels";
import {
  prepareScheduleSubmission,
  type ScheduleAudience,
  scheduleItemToForm as sharedScheduleItemToForm,
} from "@hackos/shared/schedule-form";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/csr/CalendarDots";
import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { TranslateIcon } from "@phosphor-icons/react/dist/csr/Translate";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import { DateTimeInput } from "@/components/common/datetime-input";
import { GuestSpeakersField } from "@/components/common/guest-speakers-field";
import { MultiSelect } from "@/components/common/multi-select";
import { PublicationControls } from "@/components/common/publication-controls";
import { RsvpAudienceSelect } from "@/components/common/rsvp-audience-select";
import { SectionCard } from "@/components/common/section-card";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { Spinner } from "@/components/common/spinner";
import { StatusDot } from "@/components/common/status-dot";
import { SubmitButton } from "@/components/common/submit-button";
import { type UserOption, UserPicker } from "@/components/common/user-picker";
import {
  CateringSettingsPanel,
  type RsvpSaveController,
} from "@/components/onboarding/catering-settings";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useAudienceRoles } from "@/hooks/use-audience-roles";
import { ApiError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { fromDatetimeLocal, toDatetimeLocal } from "@/lib/datetime";
import { type Translate, useLocale } from "@/lib/i18n";
import {
  logisticsApi,
  type PublicScheduleItem,
  type ScheduleInput,
  type ScheduleOwner,
  type ScheduleSpeaker,
  type ScheduleTranslations,
} from "@/lib/logistics";
import type { RsvpKind } from "@/lib/rsvp";
import { toast } from "@/lib/toast";
import type { Language } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ScheduleLinksFields } from "./schedule-links-fields";

const LANGUAGES = ["es", "gl", "en"] as const;

function languageTag(language: Language, t: Translate): string {
  return t(language === "es" ? "spanishTag" : language === "gl" ? "galicianTag" : "englishTag");
}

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

function hasSecondaryContent(form: ScheduleInput): boolean {
  return Boolean(
    form.speakerUserIds?.length ||
      form.enterpriseIds?.length ||
      form.guestSpeakers?.length ||
      form.notes?.trim() ||
      form.contactNote?.trim(),
  );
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
  claim,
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
  /** H68: the company holding this slot, and how to free it. */
  claim?: { name: string; onRelease: () => Promise<void> };
  confirmTimeChange?: boolean;
}) {
  const { t, language: accountLanguage } = useLocale();
  const [values, setValues] = useState(initial);
  const [pending, setPending] = useState(false);
  const [confirmRetime, setConfirmRetime] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(() => hasSecondaryContent(initial));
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
  const [translateAvailable, setTranslateAvailable] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [writingLanguage, setWritingLanguage] = useState<Language>(accountLanguage);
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
      setAdvancedOpen(hasSecondaryContent(initial));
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

  useEffect(() => {
    let cancelled = false;
    logisticsApi
      .scheduleTranslateAvailability()
      .then((result) => {
        if (!cancelled) setTranslateAvailable(result.available);
      })
      .catch(() => {
        if (!cancelled) setTranslateAvailable(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const targetLanguages = LANGUAGES.filter((language) => language !== accountLanguage);
  // Automatic translation only ever fills a blank locale — once one has
  // translated text, redoing it means clearing it by hand first (mirrors
  // announcements' "only fill languages that are still empty" rule).
  const blankTargetLanguages = targetLanguages.filter((language) => !translations[language]?.title);

  async function autoTranslate() {
    if (blankTargetLanguages.length === 0) return;
    setTranslating(true);
    try {
      const result = await logisticsApi.translateScheduleContent({
        title: values.title,
        description: values.description,
        targetLanguages: blankTargetLanguages,
      });
      setTranslations((prev) => ({ ...prev, ...result }));
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotTranslate")), t("toastTranslate"));
    } finally {
      setTranslating(false);
    }
  }

  const writingOwn = writingLanguage === accountLanguage;
  const titleValue = writingOwn ? values.title : (translations[writingLanguage]?.title ?? "");
  const descriptionValue = writingOwn
    ? (values.description ?? "")
    : (translations[writingLanguage]?.description ?? "");
  function writeField(field: "title" | "description", value: string) {
    if (writingOwn) setValues((v) => ({ ...v, [field]: value }));
    else setTranslationField(writingLanguage, field, value);
  }
  const filledLanguages = new Set<Language>(
    LANGUAGES.filter((language) =>
      language === accountLanguage
        ? Boolean(values.title.trim() || values.description?.trim())
        : Boolean(
            translations[language]?.title?.trim() || translations[language]?.description?.trim(),
          ),
    ),
  );

  function setTranslationField(language: Language, field: "title" | "description", value: string) {
    setTranslations((prev) => ({
      ...prev,
      [language]: { ...prev[language as keyof ScheduleTranslations], [field]: value },
    }));
  }

  async function submit(confirmed = false) {
    if (
      !confirmed &&
      confirmTimeChange &&
      values.visibility !== "hidden" &&
      (values.startsAt !== initial.startsAt || values.endsAt !== initial.endsAt)
    ) {
      setConfirmRetime(true);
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
        <div className="space-y-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="schedule-title">{t("titleLabel")}</Label>
              <LanguageMenu
                writing={writingLanguage}
                onWriting={setWritingLanguage}
                filled={filledLanguages}
                canTranslate={translateAvailable && blankTargetLanguages.length > 0}
                translating={translating}
                onTranslate={() => void autoTranslate()}
              />
            </div>
            <Input
              id="schedule-title"
              value={titleValue}
              onChange={(e) => writeField("title", e.target.value)}
              placeholder={t("openingCeremonyPlaceholder")}
              className="h-auto border-0 bg-transparent px-0 py-1 text-2xl font-semibold shadow-none focus-visible:ring-0 md:text-2xl"
            />
          </div>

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
            <Field id="schedule-type" label={t("colType")} className="min-w-0">
              <Select
                value={values.type ?? "activity"}
                onValueChange={(type) => {
                  setValues((v) => ({
                    ...v,
                    type,
                    requiresScan: isMealActivityKind(type) || v.requiresScan,
                  }));
                }}
              >
                <SelectTrigger id="schedule-type" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ACTIVITY_KINDS.map((type) => (
                    <SelectItem key={type} value={type}>
                      {scheduleTypeLabel(type, t)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field id="schedule-location" label={t("locationLabel")} className="min-w-0">
              <Input
                id="schedule-location"
                value={values.location ?? ""}
                onChange={(e) => setValues((v) => ({ ...v, location: e.target.value }))}
                placeholder={t("mainHallPlaceholder")}
              />
            </Field>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="schedule-description">{t("descriptionLabel")}</Label>
              <LanguageMenu
                writing={writingLanguage}
                onWriting={setWritingLanguage}
                filled={filledLanguages}
                canTranslate={translateAvailable && blankTargetLanguages.length > 0}
                translating={translating}
                onTranslate={() => void autoTranslate()}
              />
            </div>
            <Textarea
              id="schedule-description"
              value={descriptionValue}
              onChange={(e) => writeField("description", e.target.value)}
              placeholder={t("visibleInPublicAgenda")}
            />
          </div>
        </div>

        <div className="space-y-5 border-t pt-5">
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

          {!isMeal && (
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="sponsor-slot" className="font-normal">
                {t("sponsorSlotLabel")}
              </Label>
              <Switch
                id="sponsor-slot"
                checked={values.sponsorSlot === true}
                disabled={Boolean(claim) || values.sponsorReference === true}
                onCheckedChange={(sponsorSlot) => setValues((v) => ({ ...v, sponsorSlot }))}
              />
            </div>
          )}
          {claim && <SlotHolder {...claim} />}

          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="sponsor-reference" className="font-normal">
              {t("sponsorReferenceLabel")}
            </Label>
            <Switch
              id="sponsor-reference"
              checked={values.sponsorReference === true}
              disabled={values.sponsorSlot === true}
              onCheckedChange={(sponsorReference) => setValues((v) => ({ ...v, sponsorReference }))}
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="requires-scan" className="font-normal">
              {t("registrableByScanner")}
              {isMeal ? t("mealsAlwaysRegistrable") : ""}
            </Label>
            <Switch
              id="requires-scan"
              checked={isMeal || values.requiresScan === true}
              disabled={isMeal}
              onCheckedChange={(checked) => setValues((v) => ({ ...v, requiresScan: checked }))}
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="live-activity-audience" className="font-normal">
              {t("liveActivityAudienceLabel")}
            </Label>
            <Switch
              id="live-activity-audience"
              checked={values.liveActivityAudience === true}
              onCheckedChange={(checked) =>
                setValues((v) => ({ ...v, liveActivityAudience: checked }))
              }
            />
          </div>
        </div>

        <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
          <CollapsibleTrigger asChild>
            <Button type="button" variant="ghost" size="sm" className="text-muted-foreground -ml-2">
              <CaretDownIcon
                aria-hidden="true"
                className={cn("size-4 transition-transform", advancedOpen && "rotate-180")}
              />
              {t("moreOptions")}
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-6 pt-3">
            <div className="space-y-5">
              <ScheduleLinksFields
                speakerUserIds={values.speakerUserIds ?? []}
                enterpriseIds={values.enterpriseIds ?? []}
                initialSpeakers={initialSpeakers}
                onChange={(next) => setValues((v) => ({ ...v, ...next }))}
              />
              <GuestSpeakersField
                value={values.guestSpeakers ?? []}
                onChange={(guestSpeakers) => setValues((v) => ({ ...v, guestSpeakers }))}
              />
            </div>
            <section aria-labelledby="schedule-rsvp-title" className="space-y-3 border-t pt-5">
              <h3 id="schedule-rsvp-title" className="type-label text-muted-foreground">
                {t("rsvpSectionTitle")}
              </h3>
              {scheduleId ? (
                <CateringSettingsPanel scheduleId={scheduleId} onController={setRsvpController} />
              ) : (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <Label htmlFor="schedule-rsvp-enabled" className="font-normal">
                      {t("rsvpEnabled")}
                    </Label>
                    <Switch
                      id="schedule-rsvp-enabled"
                      checked={rsvpEnabled}
                      onCheckedChange={(enabled) => {
                        setRsvpEnabled(enabled);
                        if (!enabled) setRsvpRoleIds([]);
                      }}
                    />
                  </div>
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
            </section>
            <div className="space-y-5 border-t pt-5">
              <Field id="schedule-notes" label={t("internalNotesLabel")}>
                <Textarea
                  id="schedule-notes"
                  value={values.notes ?? ""}
                  onChange={(e) => setValues((v) => ({ ...v, notes: e.target.value }))}
                  placeholder={t("notesPlaceholder")}
                />
              </Field>
              <Field id="schedule-contact-note" label={t("contactNoteLabel")}>
                <Input
                  id="schedule-contact-note"
                  value={values.contactNote ?? ""}
                  onChange={(e) => setValues((v) => ({ ...v, contactNote: e.target.value }))}
                  placeholder={t("contactNotePlaceholder")}
                />
              </Field>
              {scheduleId ? (
                <OwnersField scheduleId={scheduleId} />
              ) : (
                <PendingOwnersField owners={pendingOwners} onChange={setPendingOwners} />
              )}
            </div>
          </CollapsibleContent>
        </Collapsible>
      </div>
      {confirmRetime && (
        <AlertModal
          open
          title={t("scheduleCalendarConfirmTitle")}
          description={t("scheduleCalendarConfirmDescription")}
          cancelLabel={t("cancel")}
          confirmLabel={t("scheduleCalendarConfirm")}
          onOpenChange={setConfirmRetime}
          onConfirm={() => {
            setConfirmRetime(false);
            void submit(true);
          }}
        />
      )}
    </SidePanelEditor>
  );
}

function SlotHolder({ name, onRelease }: { name: string; onRelease: () => Promise<void> }) {
  const { t } = useLocale();
  const [confirming, setConfirming] = useState(false);
  const [releasing, setReleasing] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3">
      <StatusDot tone="success" className="min-w-0">
        <span className="truncate">{name}</span>
      </StatusDot>
      <Button type="button" size="sm" variant="outline" onClick={() => setConfirming(true)}>
        {t("slotRelease")}
      </Button>
      <AlertModal
        open={confirming}
        onOpenChange={setConfirming}
        title={t("slotReleaseTitle")}
        description={t("slotReleaseConsequence")}
        cancelLabel={t("cancel")}
        confirmLabel={t("slotRelease")}
        destructive
        pending={releasing}
        onConfirm={() => {
          setReleasing(true);
          void onRelease().finally(() => {
            setReleasing(false);
            setConfirming(false);
          });
        }}
      />
    </div>
  );
}

function LanguageMenu({
  writing,
  onWriting,
  filled,
  canTranslate,
  translating,
  onTranslate,
}: {
  writing: Language;
  onWriting: (language: Language) => void;
  filled: ReadonlySet<Language>;
  canTranslate: boolean;
  translating: boolean;
  onTranslate: () => void;
}) {
  const { t } = useLocale();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={t("scheduleWritingLanguage")}
          className="text-muted-foreground gap-1.5"
        >
          <TranslateIcon aria-hidden="true" className="size-4" />
          <span className="text-xs uppercase">{writing}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {LANGUAGES.map((language) => (
          <DropdownMenuItem key={language} onSelect={() => onWriting(language)}>
            <span className="flex-1">{languageTag(language, t)}</span>
            {filled.has(language) ? (
              <span
                role="img"
                aria-label={t("scheduleLanguageFilled")}
                className="bg-primary size-1.5 rounded-full"
              />
            ) : null}
            {language === writing ? <CheckIcon aria-hidden="true" className="size-4" /> : null}
          </DropdownMenuItem>
        ))}
        {canTranslate || translating ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              disabled={translating || !canTranslate}
              onSelect={(event) => {
                event.preventDefault();
                onTranslate();
              }}
            >
              {t("translateAutomatically")}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Field({
  id,
  label,
  className,
  children,
}: {
  id: string;
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("space-y-2", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

/**
 * A pending owner assignment before the item exists (H59) — either a real
 * hackOS account picked via UserPicker, or a free-text name with no login
 * (an external vendor, a volunteer). Mirrors the addScheduleOwner union.
 */
type PendingOwner = { kind: "user"; user: UserOption } | { kind: "freeText"; name: string };

function pendingOwnerLabel(owner: PendingOwner): string {
  if (owner.kind === "freeText") return owner.name;
  return [owner.user.name, owner.user.surname].filter(Boolean).join(" ").trim() || owner.user.email;
}

function pendingOwnerKey(owner: PendingOwner): string {
  return owner.kind === "user" ? `user:${owner.user.id}` : `text:${owner.name}`;
}

/** Converts a pending owner into the shape addScheduleOwner's body expects. */
export function pendingOwnerToInput(
  owner: PendingOwner,
): { userId: number } | { freeTextName: string } {
  return owner.kind === "user" ? { userId: owner.user.id } : { freeTextName: owner.name };
}

/**
 * Responsible-person picker for a new (not-yet-created) item (H59) — a
 * schedule_owners row needs a real schedule_id, so selections just live in
 * local state here until the caller creates the item and assigns them.
 */
function PendingOwnersField({
  owners,
  onChange,
}: {
  owners: PendingOwner[];
  onChange: (next: PendingOwner[]) => void;
}) {
  const { t } = useLocale();
  const [selectedUserId, setSelectedUserId] = useState("");
  const [freeTextName, setFreeTextName] = useState("");

  const ownerIds = new Set(
    owners.filter((o) => o.kind === "user").map((o) => (o as { user: UserOption }).user.id),
  );
  async function searchAvailableUsers(query: string): Promise<UserOption[]> {
    try {
      const r = await logisticsApi.scheduleOwnerCandidates(query);
      return r.users.filter((u) => !ownerIds.has(u.id));
    } catch (err) {
      if (err instanceof ApiError && err.status === 403)
        toast.error(t("needScheduleManageSearch"), t("toastFindUsers"));
      else toast.error(t("searchFailed"), t("toastFindUsers"));
      return [];
    }
  }

  function addFreeText() {
    const name = freeTextName.trim();
    if (!name) return;
    onChange([...owners, { kind: "freeText", name }]);
    setFreeTextName("");
  }

  return (
    <SectionCard title={t("ownersLabel")}>
      <div className="space-y-4">
        <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
          <UserPicker
            value={selectedUserId}
            onChange={(value, user) => {
              setSelectedUserId(value);
              if (user && !ownerIds.has(user.id)) {
                onChange([...owners, { kind: "user", user }]);
                setSelectedUserId("");
              }
            }}
            search={searchAvailableUsers}
            minQueryLength={2}
            inDialog
          />
        </div>
        <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
          <Input
            value={freeTextName}
            onChange={(e) => setFreeTextName(e.target.value)}
            placeholder={t("ownerFreeTextPlaceholder")}
            aria-label={t("ownerFreeTextPlaceholder")}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addFreeText();
              }
            }}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!freeTextName.trim()}
            onClick={addFreeText}
          >
            {t("addAction")}
          </Button>
        </div>
        {owners.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t("noOwnersYet")}</p>
        ) : (
          <ul className="divide-border divide-y">
            {owners.map((owner) => (
              <li
                key={pendingOwnerKey(owner)}
                className="flex items-center justify-between gap-2 py-2"
              >
                <span className="text-sm">{pendingOwnerLabel(owner)}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t("remove")}
                  onClick={() =>
                    onChange(owners.filter((o) => pendingOwnerKey(o) !== pendingOwnerKey(owner)))
                  }
                >
                  <XIcon aria-hidden="true" className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </SectionCard>
  );
}

/** Responsible-person assignment (H59), mirroring enterprise MembersCard. */
function OwnersField({ scheduleId }: { scheduleId: number }) {
  const { t } = useLocale();
  const [owners, setOwners] = useState<ScheduleOwner[] | null>(null);
  const [ownersError, setOwnersError] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [freeTextName, setFreeTextName] = useState("");
  const [busy, setBusy] = useState(false);

  const loadOwners = useCallback(async () => {
    try {
      const r = await logisticsApi.scheduleOwners(scheduleId);
      setOwners(r.owners);
      setOwnersError(null);
    } catch (err) {
      setOwnersError(apiErrorText(err, t, t("couldNotLoadOwners")));
    }
  }, [scheduleId, t]);

  useEffect(() => {
    void loadOwners(); // Load owners when viewing/editing an existing schedule item.
  }, [loadOwners]);

  const ownerUserIds = new Set((owners ?? []).flatMap((o) => (o.userId ? [o.userId] : [])));
  async function searchAvailableUsers(query: string): Promise<UserOption[]> {
    try {
      const r = await logisticsApi.scheduleOwnerCandidates(query);
      return r.users.filter((u) => !ownerUserIds.has(u.id));
    } catch (err) {
      if (err instanceof ApiError && err.status === 403)
        toast.error(t("needScheduleManageSearch"), t("toastFindUsers"));
      else toast.error(t("searchFailed"), t("toastFindUsers"));
      return [];
    }
  }

  async function add(input: { userId: number } | { freeTextName: string }) {
    setBusy(true);
    try {
      await logisticsApi.addScheduleOwner(scheduleId, input);
      setSelectedUserId("");
      setFreeTextName("");
      await loadOwners();
      toast.success(t("userAffiliated"), { compactTitle: t("toastAddOwner") });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotAddUser")), t("toastAddOwner"));
    } finally {
      setBusy(false);
    }
  }

  async function remove(ownerId: number) {
    setBusy(true);
    try {
      await logisticsApi.removeScheduleOwner(scheduleId, ownerId);
      await loadOwners();
      toast.success(t("affiliationRemoved"), { compactTitle: t("toastRemoveOwner") });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotRemoveUser")), t("toastRemoveOwner"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionCard title={t("ownersLabel")}>
      <div className="space-y-4">
        <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
          <UserPicker
            id={`schedule-owner-${scheduleId}`}
            value={selectedUserId}
            onChange={setSelectedUserId}
            search={searchAvailableUsers}
            minQueryLength={2}
            inDialog
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy || !selectedUserId}
            onClick={() => add({ userId: Number(selectedUserId) })}
            loading={busy}
          >
            {t("addAction")}
          </Button>
        </div>
        <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
          <Input
            value={freeTextName}
            onChange={(e) => setFreeTextName(e.target.value)}
            placeholder={t("ownerFreeTextPlaceholder")}
            aria-label={t("ownerFreeTextPlaceholder")}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (freeTextName.trim()) add({ freeTextName: freeTextName.trim() });
              }
            }}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy || !freeTextName.trim()}
            onClick={() => add({ freeTextName: freeTextName.trim() })}
            loading={busy}
          >
            {t("addAction")}
          </Button>
        </div>
        {ownersError && owners === null ? (
          <ContextualError message={ownersError} onRetry={() => void loadOwners()} />
        ) : owners === null ? (
          <Spinner className="size-5" />
        ) : owners.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t("noOwnersYet")}</p>
        ) : (
          <ul className="divide-border divide-y">
            {owners.map((owner) => (
              <li key={owner.id} className="flex items-center justify-between gap-2 py-2">
                <span className="text-sm">
                  {owner.freeTextName ??
                    ([owner.name, owner.surname].filter(Boolean).join(" ").trim() || owner.email)}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t("remove")}
                  disabled={busy}
                  onClick={() => remove(owner.id)}
                  loading={busy}
                >
                  <XIcon aria-hidden="true" className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </SectionCard>
  );
}
