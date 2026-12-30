"use client";

import { CharacterCount, overLimit } from "@/components/common/character-count";
import { EmptyState } from "@/components/common/empty-state";
import { useOfferTranslations } from "@/components/common/saved-translation-review";
import { LANGS } from "@/lib/locale";
import { cn } from "@/lib/utils";

// H48, H59

import { ACTIVITY_KINDS, isMealActivityKind } from "@hackos/shared/activity-kinds";
import { scheduleTypeLabel } from "@hackos/shared/display-labels";
import { plainPreview } from "@hackos/shared/markdown-edit";
import {
  prepareScheduleSubmission,
  roleAudienceId,
  type ScheduleAudience,
  type ScheduleTranslationChanges,
  scheduleItemToTranslations,
  scheduleTextsIn,
  scheduleItemToForm as sharedScheduleItemToForm,
} from "@hackos/shared/schedule-form";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/csr/CalendarDots";
import { GlobeIcon } from "@phosphor-icons/react/dist/csr/Globe";
import { HandshakeIcon } from "@phosphor-icons/react/dist/csr/Handshake";
import { IdentificationBadgeIcon } from "@phosphor-icons/react/dist/csr/IdentificationBadge";
import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import { MicrophoneIcon } from "@phosphor-icons/react/dist/csr/Microphone";
import { NoteIcon } from "@phosphor-icons/react/dist/csr/Note";
import { QuestionIcon } from "@phosphor-icons/react/dist/csr/Question";
import { SparkleIcon } from "@phosphor-icons/react/dist/csr/Sparkle";
import { UserCheckIcon } from "@phosphor-icons/react/dist/csr/UserCheck";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { DateTimeInput } from "@/components/common/datetime-input";
import {
  BARE_FIELD,
  ChoiceRow,
  Row,
  RowGroup,
  RowLabel,
  SummaryRow,
} from "@/components/common/form-rows";
import { MarkdownField } from "@/components/common/markdown-field";
import { AudienceRolesStatus, RsvpAudienceRows } from "@/components/common/rsvp-audience-select";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SubmitButton } from "@/components/common/submit-button";
import {
  CateringSettingsPanel,
  type RsvpSaveController,
} from "@/components/onboarding/catering-settings";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAudienceRoles } from "@/hooks/use-audience-roles";
import {
  confirmDiscardUnsavedChanges,
  useUnsavedChangesGuard,
} from "@/hooks/use-unsaved-changes-guard";
import { apiErrorText } from "@/lib/api-error-text";
import { fromDatetimeLocal, toDatetimeLocal } from "@/lib/datetime";
import { type Translate, useLocale } from "@/lib/i18n";
import { EMPTY_I18N } from "@/lib/i18n-text";
import {
  logisticsApi,
  type PublicScheduleItem,
  type ScheduleInput,
  type ScheduleSpeaker,
  type ScheduleTranslations,
} from "@/lib/logistics";
import type { RsvpKind, RsvpSettings } from "@/lib/rsvp";
import { invalidateServerState } from "@/lib/server-state";
import { sponsorSlotsApi } from "@/lib/sponsor-slots";
import { toast } from "@/lib/toast";
import type { Language } from "@/lib/types";
import { useScheduleContent } from "./schedule-content-section";
import { CoordinatorField, type PendingOwner, useCoordinators } from "./schedule-coordinator-field";
import { ScheduleLinksFields, useScheduleLinks } from "./schedule-links-fields";
import {
  SponsorshipFields,
  sponsorMode,
  takeawayLabel,
  useSlotAssignment,
} from "./schedule-sponsorship-section";

export { pendingOwnerToInput } from "./schedule-coordinator-field";

export const emptyScheduleForm = (titleLanguage: Language): ScheduleInput => ({
  title: "",
  titleLanguage,
  description: "",
  locationI18n: EMPTY_I18N,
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
});

/**
 * H50: fields show the viewer's translation, never another language under a mismatched label.
 */
export function scheduleItemToForm(item: PublicScheduleItem, language: Language): ScheduleInput {
  const form = sharedScheduleItemToForm(item, language);
  return {
    ...form,
    speakerUserIds: (item.speakers ?? []).map((s) => s.userId),
    enterpriseIds: (item.enterprises ?? []).map((e) => e.id),
    description: form.description ?? "",
    contactNote: form.contactNote ?? "",
    notes: form.notes ?? "",
    startsAt: toDatetimeLocal(form.startsAt),
    endsAt: toDatetimeLocal(form.endsAt),
    publishAt: toDatetimeLocal(form.publishAt),
  };
}

export function scheduleDuplicateForm(
  item: PublicScheduleItem,
  language: Language,
  t: Translate,
): ScheduleInput {
  const form = scheduleItemToForm(item, language);
  return {
    ...form,
    title: form.title ? t("scheduleCopyTitle", { title: form.title }) : form.title,
    // A duplicated item must not appear on the public agenda unasked.
    visibility: "hidden",
    publishAt: null,
  };
}

export function cleanScheduleForm(form: ScheduleInput): ScheduleInput {
  return {
    title: form.title.trim(),
    titleLanguage: form.titleLanguage,
    description: form.description?.trim() || null,
    locationI18n: form.locationI18n,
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

/** Live snapshots must not replace locally edited fields. */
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
  merged.locationI18n = { ...next.locationI18n };
  for (const language of LANGS) {
    if (current.locationI18n[language] !== previous.locationI18n[language])
      merged.locationI18n[language] = current.locationI18n[language];
  }
  return merged;
}

export function mergeScheduleTranslationsRefresh(
  current: ScheduleTranslations,
  previous: ScheduleTranslations,
  next: ScheduleTranslations,
): ScheduleTranslations {
  const merged: ScheduleTranslations = { ...next };
  for (const language of LANGS) {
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

/** The API's limit. */
const NOTES_MAX = 4000;

type Section =
  | "description"
  | "audience"
  | "publishing"
  | "attendance"
  | "people"
  | "sponsorship"
  | "staff";

const firstAndMore = (names: string[]) =>
  names.length > 1 ? `${names[0]} +${names.length - 1}` : names[0];

const SECTION_GLYPHS = {
  description: NoteIcon,
  audience: UsersIcon,
  publishing: GlobeIcon,
  attendance: UserCheckIcon,
  people: MicrophoneIcon,
  sponsorship: HandshakeIcon,
  staff: IdentificationBadgeIcon,
} as const;

function TimelineMarker({ end = false }: { end?: boolean }) {
  return (
    <span aria-hidden="true" className="relative w-5 shrink-0">
      <span
        className={`absolute top-6.5 left-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-muted-foreground ${end ? "" : "bg-muted-foreground"}`}
      />
      <span
        className={`absolute left-1/2 border-muted-foreground border-l border-dotted ${end ? "top-0 h-4" : "top-9 bottom-0"}`}
      />
    </span>
  );
}

function TimeRow({
  id,
  label,
  value,
  end,
  timeline = true,
  error,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  end?: boolean;
  timeline?: boolean;
  error?: string;
  onChange: (value: string) => void;
}) {
  return (
    <Row
      marker={timeline ? <TimelineMarker end={end} /> : <span className="w-6 shrink-0" />}
      className="flex-wrap justify-between gap-y-1 py-2"
    >
      <RowLabel id={id} label={label} error={error} required />
      <div className="w-full sm:w-80 [&_input[type=time]]:w-32 [&_input[type=time]]:flex-none">
        <DateTimeInput
          id={id}
          value={value}
          aria-required
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={onChange}
          className="border-0 bg-muted shadow-none"
        />
      </div>
    </Row>
  );
}

export function ScheduleFormModal({
  open,
  onOpenChange,
  title,
  submitLabel,
  initial,
  initialTranslations,
  initialSpeakers = [],
  onSubmit,
  onSaved,
  scheduleId,
  claim = null,
  onAssigned,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Names the action when it is not saving an existing item. */
  submitLabel?: string;
  initial: ScheduleInput;
  initialTranslations?: ScheduleTranslations;
  initialSpeakers?: ScheduleSpeaker[];
  /**
   * H59: `pendingOwners` is only set when creating, and the caller assigns them to the new
   * item; the returned id lets staged translations be saved. An edit gets them as `translations`
   * and saves them with the title.
   */
  onSubmit: (
    values: ScheduleInput & { translations?: ScheduleTranslationChanges },
    pendingOwners: PendingOwner[],
    rsvp?: { enabled: true; kinds: RsvpKind[]; roleIds: number[] },
  ) => Promise<PublicScheduleItem>;
  /** The activity with everything this form saves, once nothing is left to save. */
  onSaved?: (item: PublicScheduleItem) => void;
  scheduleId?: number;
  /** H68 */
  claim?: { id: number; name: string } | null;
  /** H68: runs after `onSubmit`. */
  onAssigned?: () => void;
}) {
  const { t } = useLocale();
  const [values, setValues] = useState(initial);
  const [pending, setPending] = useState(false);
  const [scheduledPublish, setScheduledPublish] = useState(Boolean(initial.publishAt));
  const coordinators = useCoordinators(scheduleId);
  const { resetPending } = coordinators;
  const links = useScheduleLinks(initialSpeakers);
  const [section, setSection] = useState<Section | null>(null);
  const [attempted, setAttempted] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<string | null>(null);
  const focusTarget = useRef<string | null>(null);
  const [rsvpEnabled, setRsvpEnabled] = useState(false);
  const [rsvpRoleIds, setRsvpRoleIds] = useState<number[]>([]);
  const offerTranslations = useOfferTranslations();
  const [rsvpController, setRsvpController] = useState<RsvpSaveController | null>(null);
  // H50
  const [translations, setTranslations] = useState<ScheduleTranslations>(initialTranslations ?? {});
  const [writingLanguage, setWritingLanguage] = useState<Language>(initial.titleLanguage);
  const assignment = useSlotAssignment(
    initial.sponsorSlot === true ? scheduleId : undefined,
    claim,
  );
  const beforeActivity = useRef<{
    values: Partial<ScheduleInput>;
    translations: ScheduleTranslations;
  } | null>(null);
  // H50: the texts stay around the language the form opened in, so changing the screen's language
  // never says that what was typed is in another one.
  const { titleLanguage } = values;
  const start = scheduleTextsIn(
    { values: initial, translations: initialTranslations ?? {} },
    titleLanguage,
  );
  const previousInitialRef = useRef({
    scheduleId,
    initial,
    translations: initialTranslations ?? {},
  });

  useEffect(() => {
    const previous = previousInitialRef.current;
    const next = scheduleTextsIn(
      { values: initial, translations: initialTranslations ?? {} },
      previous.scheduleId === scheduleId ? previous.initial.titleLanguage : initial.titleLanguage,
    );
    if (previous.scheduleId !== scheduleId) {
      setValues(initial);
      setWritingLanguage(initial.titleLanguage);
      setScheduledPublish(Boolean(initial.publishAt));
      resetPending();
      beforeActivity.current = null;
      setSection(null);
      setAttempted(false);
      setRsvpEnabled(false);
      setRsvpRoleIds([]);
      setTranslations(next.translations);
    } else if (
      !sameValue(previous.initial, next.values) ||
      !sameValue(previous.translations, next.translations)
    ) {
      setValues((current) => mergeScheduleRefresh(current, previous.initial, next.values));
      setTranslations((current) =>
        mergeScheduleTranslationsRefresh(current, previous.translations, next.translations),
      );
      setScheduledPublish((current) =>
        current !== Boolean(previous.initial.publishAt) ? current : Boolean(initial.publishAt),
      );
    }
    previousInitialRef.current = {
      scheduleId,
      initial: next.values,
      translations: next.translations,
    };
  }, [initial, initialTranslations, scheduleId, resetPending]);

  const assigning = sponsorMode(values) === "slot" && assignment.dirty;
  const takeaway = assigning ? takeawayLabel(assignment) : null;

  async function submit() {
    if (showFirstError()) return;
    const prepared = prepareScheduleSubmission(
      values,
      translations,
      scheduleId ? start : undefined,
    );
    if (!prepared) return;
    setPending(true);
    try {
      const rsvp =
        !scheduleId && rsvpEnabled
          ? ({ enabled: true, kinds: [] as RsvpKind[], roleIds: rsvpRoleIds } as const)
          : undefined;
      // First, so the item's content reaches the activity now in the slot, not the one leaving it.
      if (scheduleId && assigning) {
        try {
          await sponsorSlotsApi.assignAsStaff(scheduleId, {
            enterpriseId: assignment.enterpriseId,
            activityId: assignment.activityId,
          });
          onAssigned?.();
        } catch (err) {
          toast.error(apiErrorText(err, t, t("couldNotAssignSlot")), t("toastAssignSlot"));
          return;
        }
      }
      const submitted = scheduleId
        ? { ...prepared.values, translations: prepared.changes }
        : prepared.values;
      let result = rsvp
        ? await onSubmit(submitted, coordinators.pending, rsvp)
        : await onSubmit(submitted, coordinators.pending);
      if (!scheduleId && Object.keys(prepared.translations).length > 0) {
        result = await logisticsApi.saveScheduleTranslations(result.id, prepared.translations);
      }
      let savedRsvp: RsvpSettings | null = null;
      if (rsvpController?.dirty) {
        try {
          savedRsvp = await rsvpController.save();
        } catch (err) {
          toast.error(
            apiErrorText(err, t, t("couldNotSaveRsvpSettings")),
            t("toastSaveRsvpSettings"),
          );
        }
      }
      onSaved?.(result);
      if (savedRsvp?.enabled) {
        offerTranslations({
          type: "rsvp",
          id: savedRsvp.activityId,
          content: { name: savedRsvp.nameI18n, description: savedRsvp.descriptionI18n },
          onApproved: () => invalidateServerState(["schedule", "rsvp", scheduleId]),
        });
      }
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotSaveScheduleItem")), t("toastSaveActivity"));
    } finally {
      setPending(false);
    }
  }

  /** H69 */
  function showSlotContent(enterpriseId: number | null, activityId: number | null) {
    const activity = assignment.companies
      ?.find((company) => company.id === enterpriseId)
      ?.activities.find((candidate) => candidate.id === activityId);
    const content =
      activity?.content ?? (assignment.savedActivity !== null ? assignment.emptyContent : null);
    const before = beforeActivity.current ?? {
      values: {
        title: values.title,
        description: values.description,
        type: values.type,
        guestSpeakers: values.guestSpeakers,
        speakerUserIds: values.speakerUserIds,
      },
      translations,
    };
    beforeActivity.current = before;
    const companies = (values.enterpriseIds ?? []).filter((id) => id !== assignment.enterpriseId);
    const enterpriseIds =
      enterpriseId === null || companies.includes(enterpriseId)
        ? companies
        : [...companies, enterpriseId];

    if (!content) {
      setValues((v) => ({ ...v, ...before.values, enterpriseIds }));
      setTranslations(before.translations);
      return;
    }
    const item = {
      ...content,
      type: content.type ?? values.type,
      startsAt: "",
      endsAt: "",
    };
    const form = sharedScheduleItemToForm(item, titleLanguage);
    links.setPicked((picked) => ({
      ...picked,
      ...Object.fromEntries(
        content.speakers.map((speaker) => [
          speaker.userId,
          picked[speaker.userId] ?? { name: speaker.name, avatarUrl: speaker.photoUrl },
        ]),
      ),
    }));
    setValues((v) => ({
      ...v,
      title: form.title,
      description: form.description ?? "",
      type: form.type,
      guestSpeakers: content.guestSpeakers,
      speakerUserIds: content.speakers.map((speaker) => speaker.userId),
      enterpriseIds,
    }));
    setTranslations(scheduleItemToTranslations(item, titleLanguage));
  }
  const stagedAssignment = {
    ...assignment,
    chooseCompany: (next: number | null) => {
      showSlotContent(next, next === (claim?.id ?? null) ? assignment.savedActivity : null);
      assignment.chooseCompany(next);
    },
    chooseActivity: (next: number | null) => {
      showSlotContent(assignment.enterpriseId, next);
      assignment.chooseActivity(next);
    },
  };

  // One language is enough: the title may live in any of the three.
  const hasAnyTitle =
    values.title.trim() !== "" ||
    Object.values(translations).some((translation) => translation?.title?.trim());
  const isMeal = isMealActivityKind(values.type);
  const rsvpInvalid = (rsvpEnabled && rsvpRoleIds.length === 0) || rsvpController?.invalid === true;
  const audienceRoles = useAudienceRoles();
  const content = useScheduleContent({
    values,
    setValues,
    translations,
    setTranslations,
    writingLanguage,
    setWritingLanguage,
  });

  const errors = {
    title: hasAnyTitle ? undefined : t("scheduleTitleRequired"),
    time:
      !values.startsAt || !values.endsAt
        ? t("scheduleDatesRequired")
        : new Date(values.endsAt) <= new Date(values.startsAt)
          ? t("scheduleEndBeforeStart")
          : undefined,
    attendance: rsvpInvalid ? t("rsvpKindsRequired") : undefined,
    // Its counter says it under the field.
    notes: overLimit(values.notes ?? "", NOTES_MAX),
  };
  const shown = attempted ? errors : { title: undefined, time: undefined, attendance: undefined };

  function showFirstError(): boolean {
    const target = errors.title
      ? { section: null, selector: "#schedule-title" }
      : errors.time
        ? {
            section: null,
            selector: values.startsAt ? "#schedule-ends" : "#schedule-starts",
          }
        : errors.attendance
          ? {
              section: "attendance" as const,
              selector: '[id$="-audience"] input, [id$="-audience"]:not(fieldset)',
            }
          : errors.notes
            ? { section: "staff" as const, selector: "#schedule-notes" }
            : null;
    setAttempted(Boolean(target));
    if (!target) return false;
    if (target.section) openSection(target.section);
    else setSection(null);
    focusTarget.current = target.selector;
    return true;
  }

  function openSection(next: Section) {
    returnFocus.current = `#schedule-row-${next}`;
    focusTarget.current = `#schedule-view-${next}`;
    setSection(next);
  }

  function closeSection() {
    focusTarget.current = returnFocus.current;
    setSection(null);
  }

  // After the view has changed: a hidden element cannot take focus.
  useLayoutEffect(() => {
    const selector = focusTarget.current;
    if (!selector) return;
    focusTarget.current = null;
    const scroller = body.current;
    if (scroller && section) scroller.scrollTop = 0;
    const view = section ? scroller?.querySelector(`#schedule-view-${section}`) : scroller;
    (
      view?.querySelector<HTMLElement>(selector) ?? scroller?.querySelector<HTMLElement>(selector)
    )?.focus();
  });

  const dirty =
    !sameValue(values, start.values) ||
    !sameValue(translations, start.translations) ||
    coordinators.pending.length > 0 ||
    rsvpEnabled ||
    rsvpController?.dirty === true ||
    assignment.dirty;
  useUnsavedChangesGuard(open && dirty);

  // The sheet can call its dismissal handlers from an earlier render (React 19.2 useEffectEvent).
  const latest = useRef({ dirty, section });
  latest.current = { dirty, section };

  async function requestClose(next: boolean) {
    if (!next && !(await confirmDiscardUnsavedChanges(latest.current.dirty))) return;
    onOpenChange(next);
  }

  const roleIds = new Set((values.audiences ?? []).flatMap((tag) => roleAudienceId(tag) ?? []));
  const audienceSummary = audienceRoles.roles
    .filter((role) => roleIds.has(role.id))
    .map((role) => role.name)
    .join(", ");
  const publishing =
    values.visibility === "shown" ? "shown" : scheduledPublish ? "scheduled" : "draft";
  const publishingSummary = t(
    publishing === "shown"
      ? "scheduleVisibilityShown"
      : publishing === "scheduled"
        ? "scheduleVisibilityScheduled"
        : "scheduleDraftBadge",
  );

  function choosePublishing(state: "draft" | "scheduled" | "shown") {
    setScheduledPublish(state === "scheduled");
    setValues((v) => ({
      ...v,
      visibility: state === "shown" ? "shown" : "hidden",
      publishAt:
        state === "scheduled"
          ? v.publishAt || toDatetimeLocal(new Date(Date.now() + 3_600_000).toISOString())
          : null,
    }));
  }
  const asksRsvp = scheduleId ? rsvpController?.enabled === true : rsvpEnabled;
  const attendanceSummary = [
    asksRsvp ? t("rsvpEnabled") : null,
    isMeal || values.requiresScan ? "QR" : null,
  ]
    .filter(Boolean)
    .join(", ");
  const peopleLabel = t(
    links.companiesAvailable ? "scheduleSpeakersCompanies" : "scheduleSpeakersLabel",
  );
  const peopleSummary = firstAndMore([
    ...(values.speakerUserIds ?? []).map((id) => links.picked[id]?.name ?? String(id)),
    ...(values.guestSpeakers ?? []),
    ...(values.enterpriseIds ?? []).flatMap(
      (id) => links.enterprises.find((company) => company.id === id)?.name ?? [],
    ),
  ]);
  const mode = sponsorMode(values);
  const holder =
    mode === "slot"
      ? (assignment.companies?.find((company) => company.id === assignment.enterpriseId)?.name ??
        (assignment.enterpriseId === claim?.id ? claim?.name : undefined))
      : undefined;
  const sponsorshipSummary = [
    t(
      mode === "slot"
        ? "sponsorModeSlot"
        : mode === "reference"
          ? "sponsorModeReference"
          : "sponsorModeNone",
    ),
    holder,
  ]
    .filter(Boolean)
    .join(", ");
  const staffSummary =
    firstAndMore(coordinators.owners.map((owner) => owner.name)) ??
    (values.contactNote || plainPreview(values.notes ?? ""));

  const sectionTitles: Record<Section, string> = {
    description: t("descriptionLabel"),
    audience: t("audienceLabel"),
    publishing: t("scheduleSectionVisibility"),
    attendance: t("scheduleSectionAttendance"),
    people: peopleLabel,
    sponsorship: t("scheduleSectionSponsorship"),
    staff: t("scheduleStaffInformation"),
  };

  // Subviews stay mounted while hidden: they hold drafts that the one Save persists.
  const view = (name: Section, children: React.ReactNode) => (
    <section
      id={`schedule-view-${name}`}
      aria-label={sectionTitles[name]}
      tabIndex={-1}
      hidden={section !== name}
      className="outline-none"
    >
      <div className="space-y-(--space-within-section)">{children}</div>
    </section>
  );

  return (
    <SidePanelEditor
      size="wide"
      open={open}
      pending={pending}
      dirty={dirty}
      onOpenChange={(next) => void requestClose(next)}
      title={section ? sectionTitles[section] : title}
      icon={section ? SECTION_GLYPHS[section] : CalendarDotsIcon}
      back={section ? { onClick: closeSection, label: t("back") } : undefined}
      bodyRef={body}
      onEscapeKeyDown={(event) => {
        if (!latest.current.section) return;
        event.preventDefault();
        closeSection();
      }}
      cancel={!section}
      footer={
        section ? (
          <Button onClick={closeSection}>{t("done")}</Button>
        ) : (
          <SubmitButton
            variant={takeaway ? "warning" : "default"}
            pending={pending}
            onClick={() => void submit()}
          >
            {takeaway ? t(takeaway) : (submitLabel ?? t("saveChanges"))}
          </SubmitButton>
        )
      }
    >
      <div hidden={section !== null}>
        <div className="space-y-(--space-within-section)">
          <RowGroup>
            <div className="pr-2 pl-4">
              <div className="flex items-center gap-2">
                <Textarea
                  id="schedule-title"
                  rows={1}
                  aria-label={t("titleLabel")}
                  aria-required
                  aria-invalid={Boolean(shown.title)}
                  aria-describedby={shown.title ? "schedule-title-error" : undefined}
                  value={content.title}
                  onChange={(e) => content.write("title", e.target.value.replace(/\n/g, " "))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.preventDefault();
                  }}
                  placeholder={`${t("titleLabel")} *`}
                  className={`${BARE_FIELD} min-h-0 min-w-0 flex-1 resize-none py-4 text-2xl font-semibold`}
                />
                {content.languageMenu("title")}
              </div>
              {shown.title && (
                <FieldError id="schedule-title-error" className="-mt-4.5 mb-0">
                  {shown.title}
                </FieldError>
              )}
            </div>
          </RowGroup>

          <RowGroup>
            <TimeRow
              id="schedule-starts"
              label={t("colStarts")}
              value={values.startsAt}
              onChange={(startsAt) => setValues((v) => ({ ...v, startsAt }))}
            />
            <TimeRow
              id="schedule-ends"
              label={t("endsLabel")}
              value={values.endsAt}
              end
              error={shown.time}
              onChange={(endsAt) => setValues((v) => ({ ...v, endsAt }))}
            />
          </RowGroup>

          <RowGroup>
            <Row icon={MapPinIcon}>
              <Label htmlFor="schedule-location" className="shrink-0 font-normal">
                {t("locationLabel")}
              </Label>
              <Input
                id="schedule-location"
                lang={writingLanguage}
                maxLength={300}
                value={content.location}
                onChange={(e) => content.write("location", e.target.value)}
                className={cn(BARE_FIELD, "text-right")}
              />
              {/* Ends where the title's does. */}
              <div className="-mr-2">{content.languageMenu("location")}</div>
            </Row>
            <SummaryRow
              id="schedule-row-description"
              icon={NoteIcon}
              label={t("descriptionLabel")}
              value={plainPreview(content.description)}
              muted={!content.description}
              onOpen={() => openSection("description")}
            />
          </RowGroup>

          <RowGroup title={t("scheduleOptionsHeading")}>
            <Row icon={SparkleIcon} className="justify-between">
              <Label htmlFor="schedule-type" className="font-normal">
                {t("colType")}
              </Label>
              <Select
                bare
                value={values.type ?? "activity"}
                onValueChange={(type) =>
                  setValues((v) => ({
                    ...v,
                    type,
                    requiresScan: isMealActivityKind(type) || v.requiresScan,
                  }))
                }
              >
                <SelectTrigger id="schedule-type" className="text-muted-foreground">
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
            </Row>
            <SummaryRow
              id="schedule-row-audience"
              icon={UsersIcon}
              label={t("audienceLabel")}
              value={audienceSummary || t("audienceEveryone")}
              onOpen={() => openSection("audience")}
            />
            <SummaryRow
              id="schedule-row-publishing"
              icon={GlobeIcon}
              label={t("scheduleSectionVisibility")}
              value={publishingSummary}
              onOpen={() => openSection("publishing")}
            />
            <SummaryRow
              id="schedule-row-attendance"
              icon={UserCheckIcon}
              label={t("scheduleSectionAttendance")}
              value={attendanceSummary}
              error={shown.attendance}
              onOpen={() => openSection("attendance")}
            />
            <SummaryRow
              id="schedule-row-people"
              icon={MicrophoneIcon}
              label={peopleLabel}
              value={peopleSummary}
              onOpen={() => openSection("people")}
            />
            <SummaryRow
              id="schedule-row-sponsorship"
              icon={HandshakeIcon}
              label={t("scheduleSectionSponsorship")}
              value={sponsorshipSummary}
              error={
                assignment.error
                  ? apiErrorText(assignment.error, t, t("couldNotLoadAssignment"))
                  : undefined
              }
              onOpen={() => openSection("sponsorship")}
            />
            <SummaryRow
              id="schedule-row-staff"
              icon={IdentificationBadgeIcon}
              label={t("scheduleStaffInformation")}
              value={staffSummary}
              onOpen={() => openSection("staff")}
            />
          </RowGroup>
        </div>
      </div>

      {content.translationPanel}
      {view(
        "description",
        <MarkdownField
          bare
          id="schedule-description"
          label={t("descriptionLabel")}
          action={content.languageMenu("description")}
          value={content.description}
          onChange={(value) => content.write("description", value)}
        />,
      )}

      {view(
        "audience",
        <RowGroup>
          <fieldset className="contents">
            <legend className="sr-only">{t("audienceLabel")}</legend>
            <AudienceRolesStatus audienceRoles={audienceRoles} />
            {audienceRoles.roles.map((role) => (
              <ChoiceRow
                key={role.id}
                id={`schedule-audience-${role.id}`}
                type="checkbox"
                label={role.name}
                checked={roleIds.has(role.id)}
                onChange={(event) => {
                  const { checked } = event.target;
                  setValues((v) => {
                    const tag: ScheduleAudience = `role:${role.id}`;
                    const rest = (v.audiences ?? []).filter((other) => other !== tag);
                    return { ...v, audiences: checked ? [...rest, tag] : rest };
                  });
                }}
              />
            ))}
          </fieldset>
        </RowGroup>,
      )}

      {view(
        "publishing",
        <>
          <RowGroup>
            <fieldset className="contents">
              <legend className="sr-only">{t("scheduleSectionVisibility")}</legend>
              {(
                [
                  ["draft", t("scheduleDraftBadge")],
                  ["scheduled", t("scheduleVisibilityScheduled")],
                  ["shown", t("scheduleVisibilityShown")],
                ] as const
              ).map(([state, label]) => (
                <Fragment key={state}>
                  <ChoiceRow
                    type="radio"
                    name="schedule-publication"
                    value={state}
                    label={label}
                    checked={publishing === state}
                    onChange={() => choosePublishing(state)}
                  />
                  {state === "scheduled" && publishing === "scheduled" && (
                    <TimeRow
                      id="schedule-publication-publish-at"
                      timeline={false}
                      label={t("publishAtLabel")}
                      value={values.publishAt ?? ""}
                      onChange={(publishAt) =>
                        setValues((v) => ({ ...v, publishAt: publishAt || null }))
                      }
                    />
                  )}
                </Fragment>
              ))}
            </fieldset>
          </RowGroup>
          <RowGroup>
            <ChoiceRow
              id="live-activity-audience"
              type="checkbox"
              label={t("liveActivityAudienceLabel")}
              checked={values.liveActivityAudience === true}
              onChange={(event) => {
                const liveActivityAudience = event.target.checked;
                setValues((v) => ({ ...v, liveActivityAudience }));
              }}
            />
          </RowGroup>
        </>,
      )}

      {view(
        "attendance",
        <>
          <RowGroup>
            <ChoiceRow
              id="requires-scan"
              type="checkbox"
              label={`${t("registrableByScanner")}${isMeal ? t("mealsAlwaysRegistrable") : ""}`}
              checked={isMeal || values.requiresScan === true}
              disabled={isMeal}
              onChange={(event) => {
                const requiresScan = event.target.checked;
                setValues((v) => ({ ...v, requiresScan }));
              }}
            />
          </RowGroup>
          {scheduleId ? (
            <CateringSettingsPanel scheduleId={scheduleId} onController={setRsvpController} />
          ) : (
            <>
              <RowGroup>
                <ChoiceRow
                  id="schedule-rsvp-enabled"
                  type="checkbox"
                  label={t("rsvpEnabled")}
                  checked={rsvpEnabled}
                  onChange={(event) => {
                    setRsvpEnabled(event.target.checked);
                    if (!event.target.checked) setRsvpRoleIds([]);
                  }}
                />
                {rsvpEnabled && (
                  <RsvpAudienceRows
                    required
                    id="schedule-rsvp-audience"
                    value={rsvpRoleIds}
                    onChange={setRsvpRoleIds}
                  />
                )}
              </RowGroup>
              {rsvpEnabled && isMeal && (
                <EmptyState art="contacts" inline title={t("rsvpMealsNoParticipants")} />
              )}
              {rsvpEnabled && rsvpInvalid && <FieldError>{t("rsvpKindsRequired")}</FieldError>}
            </>
          )}
        </>,
      )}

      {view(
        "people",
        <ScheduleLinksFields
          speakerUserIds={values.speakerUserIds ?? []}
          guestSpeakers={values.guestSpeakers ?? []}
          enterpriseIds={values.enterpriseIds ?? []}
          links={links}
          onChange={(next) => setValues((v) => ({ ...v, ...next }))}
        />,
      )}

      {view(
        "sponsorship",
        <SponsorshipFields values={values} setValues={setValues} assignment={stagedAssignment} />,
      )}

      {view(
        "staff",
        <>
          <CoordinatorField coordinators={coordinators} />
          <RowGroup>
            <Row icon={QuestionIcon}>
              <Label htmlFor="schedule-contact-note" className="shrink-0 font-normal">
                {t("contactNoteLabel")}
              </Label>
              <Input
                id="schedule-contact-note"
                maxLength={300}
                value={values.contactNote ?? ""}
                onChange={(e) => setValues((v) => ({ ...v, contactNote: e.target.value }))}
                className={cn(BARE_FIELD, "text-right")}
              />
            </Row>
            <Row icon={NoteIcon} className="flex-col items-stretch gap-0 pt-4">
              <Label htmlFor="schedule-notes" className="font-normal">
                {t("internalNotesLabel")}
              </Label>
              <Textarea
                id="schedule-notes"
                value={values.notes ?? ""}
                onChange={(e) => setValues((v) => ({ ...v, notes: e.target.value }))}
                aria-invalid={errors.notes || undefined}
                aria-describedby="schedule-notes-count"
                className={`${BARE_FIELD} min-h-24 py-2`}
              />
              <CharacterCount
                id="schedule-notes-count"
                value={values.notes ?? ""}
                max={NOTES_MAX}
              />
            </Row>
          </RowGroup>
        </>,
      )}
    </SidePanelEditor>
  );
}
