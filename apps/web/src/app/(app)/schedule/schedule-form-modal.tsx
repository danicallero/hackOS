"use client";

// Shared schedule item create/edit modal (H48/H59) — used by the Manage
// Schedule table (/schedule; click an item's title/description cell to open
// it here for a full edit, including moving an item to a different day via
// its full Starts date).

import { ACTIVITY_KINDS, isMealActivityKind } from "@hackos/shared/activity-kinds";
import { scheduleTypeLabel } from "@hackos/shared/display-labels";
import { plainPreview } from "@hackos/shared/markdown-edit";
import {
  prepareScheduleSubmission,
  roleAudienceId,
  type ScheduleAudience,
  scheduleItemToTranslations,
  scheduleItemToForm as sharedScheduleItemToForm,
} from "@hackos/shared/schedule-form";
import { BellRingingIcon } from "@phosphor-icons/react/dist/csr/BellRinging";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/csr/CalendarDots";
import { GlobeIcon } from "@phosphor-icons/react/dist/csr/Globe";
import { HandshakeIcon } from "@phosphor-icons/react/dist/csr/Handshake";
import { IdentificationBadgeIcon } from "@phosphor-icons/react/dist/csr/IdentificationBadge";
import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import { MicrophoneIcon } from "@phosphor-icons/react/dist/csr/Microphone";
import { NoteIcon } from "@phosphor-icons/react/dist/csr/Note";
import { QuestionIcon } from "@phosphor-icons/react/dist/csr/Question";
import { ScanIcon } from "@phosphor-icons/react/dist/csr/Scan";
import { SparkleIcon } from "@phosphor-icons/react/dist/csr/Sparkle";
import { UserCheckIcon } from "@phosphor-icons/react/dist/csr/UserCheck";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { DateTimeInput } from "@/components/common/datetime-input";
import {
  BARE_FIELD,
  ChoiceRow,
  FieldError,
  Row,
  RowGroup,
  SummaryRow,
  SwitchRow,
} from "@/components/common/form-rows";
import { MarkdownField } from "@/components/common/markdown-field";
import { RsvpAudienceRows } from "@/components/common/rsvp-audience-select";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SubmitButton } from "@/components/common/submit-button";
import {
  CateringSettingsPanel,
  type RsvpSaveController,
} from "@/components/onboarding/catering-settings";
import { Button } from "@/components/ui/button";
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
import { LANGUAGES, useScheduleContent } from "./schedule-content-section";
import { CoordinatorField, type PendingOwner, useCoordinators } from "./schedule-coordinator-field";
import { ScheduleLinksFields, useScheduleLinks } from "./schedule-links-fields";
import { SponsorshipFields, sponsorMode, useSlotAssignment } from "./schedule-sponsorship-section";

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

type Section =
  | "description"
  | "audience"
  | "publishing"
  | "attendance"
  | "people"
  | "sponsorship"
  | "staff";

/** "Ada +2": enough to review a list without opening it. */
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

/** The dots and dotted tail that join the start row to the end row. */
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

/** Date and time as value chips at the trailing edge; below the label where there is no room. */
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
  /** Start and end are joined; any other date just lines up with the rows around it. */
  timeline?: boolean;
  error?: string;
  onChange: (value: string) => void;
}) {
  return (
    <Row
      marker={timeline ? <TimelineMarker end={end} /> : <span className="w-6 shrink-0" />}
      error={error}
      className="flex-wrap justify-between gap-y-1 py-2"
    >
      <Label htmlFor={id} className="font-normal">
        {label}
      </Label>
      <div className="w-full sm:w-80 [&_input[type=time]]:w-32 [&_input[type=time]]:flex-none">
        <DateTimeInput
          id={id}
          value={value}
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
  const coordinators = useCoordinators(scheduleId);
  const { resetPending } = coordinators;
  const links = useScheduleLinks(initialSpeakers);
  const [section, setSection] = useState<Section | null>(null);
  const [attempted, setAttempted] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<string | null>(null);
  const focusTarget = useRef<string | null>(null);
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
  /** What the form said before an activity was chosen, to put back when none is. */
  const beforeActivity = useRef<{
    values: Partial<ScheduleInput>;
    translations: ScheduleTranslations;
  } | null>(null);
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
      resetPending();
      beforeActivity.current = null;
      setSection(null);
      setAttempted(false);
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
  }, [initial, initialTranslations, scheduleId, accountLanguage, resetPending]);

  async function submit(confirmed: ReadonlySet<"retime" | "release"> = new Set()) {
    if (showFirstError()) return;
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
      // First: the item's content then reaches the activity now in the slot, not the one leaving it.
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
      const result = rsvp
        ? await onSubmit(prepared.values, coordinators.pending, rsvp)
        : await onSubmit(prepared.values, coordinators.pending);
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

  /** H69: the item says what the chosen activity says, and lists its company. */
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
    const form = sharedScheduleItemToForm(item, accountLanguage);
    links.setPicked((picked) => ({
      ...picked,
      ...Object.fromEntries(
        content.speakers.map((speaker) => [
          speaker.userId,
          picked[speaker.userId] ?? { name: speaker.name, avatarUrl: null },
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
    setTranslations(scheduleItemToTranslations(item, accountLanguage));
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
  };
  const shown = attempted ? errors : { title: undefined, time: undefined, attendance: undefined };

  /** Takes the editor to the first invalid field, opening its group. */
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
    !sameValue(values, initial) ||
    !sameValue(translations, initialTranslations ?? {}) ||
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
  const attendanceSummary = [asksRsvp ? "RSVP" : null, isMeal || values.requiresScan ? "QR" : null]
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
      <div className="space-y-5">{children}</div>
    </section>
  );

  return (
    <SidePanelEditor
      size="wide"
      open={open}
      onOpenChange={(next) => void requestClose(next)}
      title={section ? sectionTitles[section] : title}
      icon={section ? SECTION_GLYPHS[section] : CalendarDotsIcon}
      onBack={section ? closeSection : undefined}
      backLabel={t("back")}
      bodyRef={body}
      openHeader
      onEscapeKeyDown={(event) => {
        if (!latest.current.section) return;
        event.preventDefault();
        closeSection();
      }}
      footer={
        section ? (
          <Button className="w-full" onClick={closeSection}>
            {t("confirm")}
          </Button>
        ) : (
          <>
            <Button variant="outline" onClick={() => void requestClose(false)} disabled={pending}>
              {t("cancel")}
            </Button>
            <SubmitButton pending={pending} onClick={() => void submit()}>
              {t("save")}
            </SubmitButton>
          </>
        )
      }
    >
      <div hidden={section !== null}>
        <div className="space-y-5">
          <RowGroup>
            <div className="pr-2 pl-4">
              <div className="flex items-center gap-2">
                <Textarea
                  id="schedule-title"
                  rows={1}
                  aria-label={t("titleLabel")}
                  aria-invalid={Boolean(shown.title)}
                  aria-describedby={shown.title ? "schedule-title-error" : undefined}
                  value={content.title}
                  onChange={(e) => content.write("title", e.target.value.replace(/\n/g, " "))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.preventDefault();
                  }}
                  placeholder={t("titleLabel")}
                  className={`${BARE_FIELD} min-h-0 min-w-0 flex-1 resize-none py-4 text-2xl font-bold md:text-2xl`}
                />
                {content.languageMenu}
              </div>
              {shown.title && <FieldError id="schedule-title-error">{shown.title}</FieldError>}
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
              <Input
                id="schedule-location"
                aria-label={t("locationLabel")}
                value={values.location ?? ""}
                onChange={(e) => setValues((v) => ({ ...v, location: e.target.value }))}
                placeholder={t("locationLabel")}
                className={BARE_FIELD}
              />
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
                value={values.type ?? "activity"}
                onValueChange={(type) =>
                  setValues((v) => ({
                    ...v,
                    type,
                    requiresScan: isMealActivityKind(type) || v.requiresScan,
                  }))
                }
              >
                <SelectTrigger id="schedule-type" className={`${BARE_FIELD} text-muted-foreground`}>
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
              error={assignment.error ?? undefined}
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

      {view(
        "description",
        <MarkdownField
          bare
          id="schedule-description"
          label={t("descriptionLabel")}
          action={content.languageMenu}
          value={content.description}
          onChange={(value) => content.write("description", value)}
          placeholder={t("visibleInPublicAgenda")}
        />,
      )}

      {view(
        "audience",
        <RowGroup>
          <fieldset className="contents">
            <legend className="sr-only">{t("audienceLabel")}</legend>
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
            <SwitchRow
              id="live-activity-audience"
              icon={BellRingingIcon}
              label={t("liveActivityAudienceLabel")}
              checked={values.liveActivityAudience === true}
              onCheckedChange={(liveActivityAudience) =>
                setValues((v) => ({ ...v, liveActivityAudience }))
              }
            />
          </RowGroup>
        </>,
      )}

      {view(
        "attendance",
        <>
          <RowGroup>
            <SwitchRow
              id="requires-scan"
              icon={ScanIcon}
              label={`${t("registrableByScanner")}${isMeal ? t("mealsAlwaysRegistrable") : ""}`}
              checked={isMeal || values.requiresScan === true}
              disabled={isMeal}
              onCheckedChange={(requiresScan) => setValues((v) => ({ ...v, requiresScan }))}
            />
          </RowGroup>
          {scheduleId ? (
            <CateringSettingsPanel scheduleId={scheduleId} onController={setRsvpController} />
          ) : (
            <>
              <RowGroup>
                <SwitchRow
                  id="schedule-rsvp-enabled"
                  icon={UserCheckIcon}
                  label={t("rsvpEnabled")}
                  checked={rsvpEnabled}
                  onCheckedChange={(enabled) => {
                    setRsvpEnabled(enabled);
                    if (!enabled) setRsvpRoleIds([]);
                  }}
                />
                {rsvpEnabled && (
                  <RsvpAudienceRows
                    id="schedule-rsvp-audience"
                    value={rsvpRoleIds}
                    onChange={setRsvpRoleIds}
                  />
                )}
              </RowGroup>
              {rsvpEnabled && isMeal && (
                <p className="px-4 text-muted-foreground text-xs">{t("rsvpMealsNoParticipants")}</p>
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
              <Input
                id="schedule-contact-note"
                aria-label={t("contactNoteLabel")}
                value={values.contactNote ?? ""}
                onChange={(e) => setValues((v) => ({ ...v, contactNote: e.target.value }))}
                placeholder={t("contactNoteLabel")}
                className={BARE_FIELD}
              />
            </Row>
            <Row icon={NoteIcon}>
              <Textarea
                id="schedule-notes"
                aria-label={t("internalNotesLabel")}
                value={values.notes ?? ""}
                onChange={(e) => setValues((v) => ({ ...v, notes: e.target.value }))}
                placeholder={t("internalNotesLabel")}
                className={`${BARE_FIELD} min-h-24 py-4`}
              />
            </Row>
          </RowGroup>
        </>,
      )}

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
