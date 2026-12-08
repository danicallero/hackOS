import {
  ACTIVITY_KINDS,
  type ActivityKind,
  isMealActivityKind,
} from "@hackos/shared/activity-kinds";
import type { Language } from "@hackos/shared/locale";
import { roleAudienceId } from "@hackos/shared/schedule-form";
import {
  type ComponentProps,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { ActivityBackdrop, ActivityHero, activityTint } from "@/components/activity-hero";
import { CrossFade } from "@/components/cross-fade";
import { DateTimeField, DateTimeValueRow } from "@/components/date-time-field";
import { EntityPicker, type PickerEntity, personEntity } from "@/components/entity-picker";
import { ErrorToast, type FormError } from "@/components/error-toast";
import { BACKDROP_INK, useInk } from "@/components/form-ink";
import { FormModalShell } from "@/components/form-modal-sections";
import { Separator } from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import {
  ChoiceGroup,
  ChoiceRow,
  ChoiceRows,
  DescriptionEditor,
  EditorScreen,
  GlassSection,
  LanguageMenu,
  ListScreen,
  MenuOptionRow,
  OptionRow,
  OptionSheet,
  SwitchRow,
} from "@/components/schedule-form-parts";
import {
  CompaniesField,
  chosenCompanies,
  type SpeakerEntry,
  SpeakersField,
  useCompanies,
} from "@/components/schedule-links-fields";
import { SymbolView } from "@/components/symbol";
import { alert } from "@/lib/alert";
import { eventDayKey } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import { plainPreview } from "@/lib/markdown-edit";
import {
  type AdminScheduleItem,
  addScheduleOwner,
  deleteScheduleItem,
  fetchScheduleAudienceRoles,
  fetchScheduleOwnerCandidates,
  fetchScheduleRsvp,
  fetchScheduleTranslateAvailability,
  removeScheduleOwner,
  type ScheduleInput,
  type ScheduleOwner,
  type ScheduleRsvpSettings,
  type ScheduleTranslations,
  saveScheduleRsvp,
  saveScheduleTranslations,
  scheduleTypeLabel,
  translateScheduleContent,
} from "@/lib/schedule";
import { prepareScheduleSubmission, scheduleSaveError } from "@/lib/schedule-save";
import { colors, radius, space, type } from "@/theme";

const LANGUAGES: Language[] = ["es", "gl", "en"];

type OptionSheetKind = "audience" | "publishing" | "attendance" | "people" | "staff";

/** What a row shows of a chosen list: the first, and how many more. */
const firstAndMore = (names: string[]) =>
  names.length > 1 ? `${names[0]} +${names.length - 1}` : names[0];

/** Width reserved at the leading edge of the Start/End card for the timeline dots. */
/** The one column every leading icon and timeline mark is centred in, as wide as a row's glyph. */
const ICON_COLUMN = 20;
const TIMELINE_RAIL = ICON_COLUMN + space.md;

/** A label with its control at the trailing edge, as Calendar lays out Starts, Ends and Repeat. */
function InlineRow({ label, children }: { label: string; children: ReactNode }) {
  const ink = useInk();
  return (
    <View
      style={{
        alignItems: "center",
        flexDirection: "row",
        gap: space.md,
        minHeight: 56,
        paddingLeft: space.lg + TIMELINE_RAIL,
        paddingRight: space.lg,
      }}
    >
      <Text
        numberOfLines={1}
        style={{ color: ink.secondaryLabel, flexShrink: 1, fontSize: type.body.fontSize }}
      >
        {label}
      </Text>
      <View
        style={{ alignItems: "center", flex: 1, flexDirection: "row", justifyContent: "flex-end" }}
      >
        {children}
      </View>
    </View>
  );
}

/** The timeline mark in a Start/End row's rail: a filled dot with a dotted tail, then a ring. */
function TimelineMarker({ kind }: { kind: "start" | "end" }) {
  const ink = useInk();
  const center = 28;
  const tail = {
    borderColor: ink.tertiaryLabel,
    borderLeftWidth: 1.5,
    borderStyle: "dotted",
    position: "absolute",
    width: 0,
  } as const;
  return (
    <View
      pointerEvents="none"
      style={{
        alignItems: "center",
        height: 56,
        left: space.lg,
        position: "absolute",
        width: ICON_COLUMN,
      }}
    >
      {kind === "start" ? (
        <View style={{ ...tail, bottom: -4, top: center + 9 }} />
      ) : (
        <View style={{ ...tail, height: center - 9, top: -4 }} />
      )}
      <View
        style={
          kind === "start"
            ? {
                backgroundColor: ink.tertiaryLabel,
                borderRadius: radius.full,
                height: 10,
                marginTop: center - 5,
                width: 10,
              }
            : {
                borderColor: ink.tertiaryLabel,
                borderRadius: radius.full,
                borderWidth: 1.5,
                height: 10,
                marginTop: center - 5,
                width: 10,
              }
        }
      />
    </View>
  );
}

/** A Start/End row: a single value with wheels under it on iOS, the date and time chips on Android. */
function DateRow({
  label,
  value,
  marker,
  minimumDate,
  timeOnly = false,
  open,
  onToggle,
  onChange,
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
  value: Date;
  marker?: "start" | "end";
  minimumDate?: Date;
  timeOnly?: boolean;
  onChange: (date: Date) => void;
}) {
  const row =
    process.env.EXPO_OS === "ios" ? (
      <DateTimeValueRow
        label={label}
        leadingInset={space.lg + (marker ? TIMELINE_RAIL : 0)}
        minimumDate={minimumDate}
        onChange={onChange}
        onToggle={onToggle}
        open={open}
        timeOnly={timeOnly}
        value={value}
      />
    ) : (
      <InlineRow label={label}>
        <DateTimeField
          dateAccessibilityLabel={label}
          minimumDate={minimumDate}
          onChange={onChange}
          timeAccessibilityLabel={label}
          value={value}
        />
      </InlineRow>
    );
  if (!marker) return row;
  return (
    <View>
      {row}
      <TimelineMarker kind={marker} />
    </View>
  );
}

/** Width of the leading icon column of a form row, so separators start at the text. */
const FIELD_ICON_SLOT = ICON_COLUMN + space.md;

/**
 * One labelled row of a grouped form card: a leading symbol, then the field. `stacked` puts the
 * label above a wide control (date and time); `top` aligns the symbol with the first line of a
 * multiline field.
 */
function FieldRow({
  icon,
  label,
  stacked = false,
  top = false,
  children,
}: {
  icon: ComponentProps<typeof SymbolView>["name"];
  label: string;
  stacked?: boolean;
  top?: boolean;
  children: ReactNode;
}) {
  const ink = useInk();
  return (
    <View
      accessible={false}
      style={{
        alignItems: top || stacked ? "flex-start" : "center",
        flexDirection: "row",
        gap: space.md,
        minHeight: 50,
        paddingHorizontal: space.lg,
        paddingVertical: stacked ? space.md : 0,
      }}
    >
      <View
        style={{ alignItems: "center", height: 44, justifyContent: "center", width: ICON_COLUMN }}
      >
        <SymbolView accessible={false} name={icon} size={20} tintColor={ink.secondaryLabel} />
      </View>
      {stacked ? (
        <View style={{ flex: 1, gap: space.sm }}>
          <Text style={{ color: ink.secondaryLabel, fontSize: type.footnote.fontSize }}>
            {label}
          </Text>
          {children}
        </View>
      ) : (
        <View style={{ alignItems: top ? "flex-start" : "center", flex: 1, flexDirection: "row" }}>
          {children}
        </View>
      )}
    </View>
  );
}

function languageTag(language: Language, t: ReturnType<typeof useLocale>["t"]): string {
  return t(language === "es" ? "spanishTag" : language === "gl" ? "galicianTag" : "englishTag");
}

function emptyForm(): ScheduleInput {
  const now = new Date();
  const startsAt = new Date(now);
  startsAt.setMinutes(0, 0, 0);
  const endsAt = new Date(startsAt.getTime() + 60 * 60_000);
  return {
    title: "",
    description: null,
    location: null,
    type: "activity",
    requiresScan: false,
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
    visibility: "hidden",
    publishAt: null,
    audiences: [],
    liveActivityAudience: false,
    contactNote: null,
    notes: null,
  };
}

/**
 * H50 extension: `title`/`description` always resolve into the *viewer's*
 * own language, not the item's stored primary — editing an item authored in
 * another language shows/edits that viewer's translation (blank if none
 * exists yet), never a foreign-language value under a mismatched label.
 * Saving re-anchors primary_language to the editor's language server-side
 * (see the API's updateScheduleItem/reanchorPrimaryLanguage).
 */
/** The non-viewer locales' hand-edited/machine-translated title+description, including the item's original primary language if it isn't the viewer's own (H50 extension). */
export { scheduleItemToForm, scheduleItemToTranslations } from "@hackos/shared/schedule-form";

/**
 * Admin create/edit form (H59 3c) — same field set and validation as the
 * web app's ScheduleFormModal, not a reduced mobile form.
 */
export function ScheduleFormModal({
  visible,
  onClose,
  placeholder,
  initial,
  initialTranslations,
  scheduleId,
  initialOwners,
  initialSpeakers,
  initialEnterpriseIds,
  onSubmit,
  onSaved,
  onDeleted,
}: {
  visible: boolean;
  onClose: () => void;
  placeholder?: ReactNode;
  /** Present when editing; omit for create. */
  initial?: ScheduleInput;
  /**
   * Present only when editing — same reason as scheduleId below. Already
   * resolved into the *viewer's* language by scheduleItemToTranslations
   * (H50 extension): editing an item authored in another language, this
   * includes that original language as a normal translation entry.
   */
  initialTranslations?: ScheduleTranslations;
  scheduleId?: number;
  initialOwners?: ScheduleOwner[];
  initialSpeakers?: SpeakerEntry[];
  initialEnterpriseIds?: number[];
  onSubmit: (
    values: ScheduleInput,
    pendingOwners: ({ userId: number } | { freeTextName: string })[],
  ) => Promise<AdminScheduleItem>;
  /** Called after the item and its translations have both been persisted. */
  onSaved?: (item: AdminScheduleItem) => void | Promise<void>;
  /** Editing only: offers deleting the entry, and is told once it is gone. */
  onDeleted?: (id: number) => void;
}) {
  const { t, language: accountLanguage } = useLocale();
  const [values, setValues] = useState<ScheduleInput>(initial ?? emptyForm());
  const [owners, setOwners] = useState<ScheduleOwner[]>(initialOwners ?? []);
  const [speakers, setSpeakers] = useState<SpeakerEntry[]>(initialSpeakers ?? []);
  const [enterpriseIds, setEnterpriseIds] = useState<number[]>(initialEnterpriseIds ?? []);
  const [scheduledPublish, setScheduledPublish] = useState(Boolean(initial?.publishAt));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<FormError | null>(null);
  const dismissError = useCallback(() => setError(null), []);
  /** The toast leaves; this stays on the form until the next attempt. */
  const [failure, setFailure] = useState<string | null>(null);
  const clearError = useCallback(() => {
    setError(null);
    setFailure(null);
  }, []);
  // H50 extension: staged locally so translations can be filled in before
  // the item even exists — persisted right after create/update below.
  const [translations, setTranslations] = useState<ScheduleTranslations>(initialTranslations ?? {});
  const [translateAvailable, setTranslateAvailable] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [editLanguage, setEditLanguage] = useState<Language>(accountLanguage);
  const [sheet, setSheet] = useState<OptionSheetKind | null>(null);
  const companies = useCompanies();
  const [descriptionOpen, setDescriptionOpen] = useState(false);
  const [openDateRow, setOpenDateRow] = useState<"start" | "end" | "publish" | null>(null);

  /** One wheel at a time, eased open and closed. */
  function toggleDateRow(row: "start" | "end" | "publish") {
    setOpenDateRow((current) => (current === row ? null : row));
  }
  const [roles, setRoles] = useState<{ id: number; name: string }[] | null>(null);
  const [rsvpEnabled, setRsvpEnabled] = useState(false);
  const [rsvpRoleIds, setRsvpRoleIds] = useState<number[]>([]);
  const [rsvpStored, setRsvpStored] = useState<ScheduleRsvpSettings | null>(null);

  // Parents rebuild these props on every render (and the schedule now
  // refreshes in the background), so the form must only reset when it opens —
  // never wipe what the user is typing.
  const initialRef = useRef({
    initial,
    initialOwners,
    initialSpeakers,
    initialEnterpriseIds,
    initialTranslations,
  });
  initialRef.current = {
    initial,
    initialOwners,
    initialSpeakers,
    initialEnterpriseIds,
    initialTranslations,
  };
  const ready = visible && !placeholder;
  useEffect(() => {
    if (!ready) return;
    const start = initialRef.current;
    setValues(start.initial ?? emptyForm());
    setOwners(start.initialOwners ?? []);
    setSpeakers(start.initialSpeakers ?? []);
    setEnterpriseIds(start.initialEnterpriseIds ?? []);
    setScheduledPublish(Boolean(start.initial?.publishAt));
    setRsvpEnabled(false);
    setRsvpRoleIds([]);
    setRsvpStored(null);
    setTranslations(start.initialTranslations ?? {});
    setEditLanguage(accountLanguage);
    setSheet(null);
    setDescriptionOpen(false);
    clearError();
  }, [ready, accountLanguage, clearError]);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    void fetchScheduleAudienceRoles()
      .then((list) => {
        if (!cancelled) setRoles(list);
      })
      .catch(() => {
        if (!cancelled) setRoles([]);
      });
    if (scheduleId) {
      void fetchScheduleRsvp(scheduleId)
        .then((settings) => {
          if (cancelled) return;
          setRsvpStored(settings);
          setRsvpEnabled(settings.enabled);
          setRsvpRoleIds(settings.roleIds);
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [ready, scheduleId]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    void fetchScheduleTranslateAvailability()
      .then((available) => {
        if (!cancelled) setTranslateAvailable(available);
      })
      .catch(() => {
        if (!cancelled) setTranslateAvailable(false);
      });
    return () => {
      cancelled = true;
    };
  }, [visible]);

  const targetLanguages = LANGUAGES.filter((language) => language !== accountLanguage);
  // Automatic translation only ever fills a blank locale — once one has
  // translated text, redoing it means clearing it by hand first (mirrors
  // announcements' "only fill languages that are still empty" rule).
  const blankTargetLanguages = targetLanguages.filter((language) => !translations[language]?.title);

  async function autoTranslate() {
    if (blankTargetLanguages.length === 0) return;
    if (!values.title.trim()) {
      showError(t("scheduleTitleRequired"));
      return;
    }
    setTranslating(true);
    clearError();
    try {
      const result = await translateScheduleContent({
        title: values.title,
        description: values.description,
        targetLanguages: blankTargetLanguages,
      });
      setTranslations((current) => ({ ...current, ...result }));
    } catch {
      showError(t("couldNotTranslate"));
    } finally {
      setTranslating(false);
    }
  }

  // The primary value lives on the item; every other language in the staged translations.
  const editingPrimary = editLanguage === accountLanguage;
  const titleValue = editingPrimary ? values.title : (translations[editLanguage]?.title ?? "");
  const descriptionValue = editingPrimary
    ? (values.description ?? "")
    : (translations[editLanguage]?.description ?? "");

  function setTitle(title: string) {
    if (editingPrimary) setValues((current) => ({ ...current, title }));
    else
      setTranslations((current) => ({
        ...current,
        [editLanguage]: { ...current[editLanguage], title },
      }));
  }

  function setDescription(description: string) {
    if (editingPrimary) setValues((current) => ({ ...current, description: description || null }));
    else
      setTranslations((current) => ({
        ...current,
        [editLanguage]: { ...current[editLanguage], description },
      }));
  }

  const publishingState =
    values.visibility === "shown" ? "shown" : scheduledPublish ? "scheduled" : "draft";
  const publishingLabel = {
    draft: t("scheduleDraftBadge"),
    scheduled: t("scheduleVisibilityScheduled"),
    shown: t("scheduleVisibilityShown"),
  }[publishingState];
  const roleNames = (ids: number[]) =>
    ids.flatMap((id) => roles?.find((role) => role.id === id)?.name ?? []).join(", ");
  const audienceIds = (values.audiences ?? []).flatMap((tag) => roleAudienceId(tag) ?? []);
  const languageMenu = (
    <LanguageMenu
      current={editLanguage}
      onSelect={setEditLanguage}
      onTranslate={translateAvailable ? () => void autoTranslate() : undefined}
      tag={(language) => languageTag(language, t)}
      translateEnabled={!translating && blankTargetLanguages.length > 0}
      translateLabel={t("translateAutomatically")}
    />
  );

  /** Moving the start carries the end along, so the duration is kept. */
  function changeStart(date: Date) {
    setValues((current) => {
      const shift = date.getTime() - new Date(current.startsAt).getTime();
      return {
        ...current,
        startsAt: date.toISOString(),
        endsAt: new Date(new Date(current.endsAt).getTime() + shift).toISOString(),
      };
    });
  }

  function showError(message: string) {
    setError({ message });
    setFailure(message);
  }

  async function remove(id: number) {
    setPending(true);
    clearError();
    try {
      await deleteScheduleItem(id);
      onDeleted?.(id);
    } catch {
      showError(t("scheduleDeleteError"));
    } finally {
      setPending(false);
    }
  }

  function confirmDelete(id: number) {
    alert(t("scheduleDeleteConfirmTitle"), t("scheduleDeleteConfirmMessage"), [
      { text: t("cancel"), style: "cancel" },
      { text: t("scheduleDelete"), style: "destructive", onPress: () => void remove(id) },
    ]);
  }

  async function save() {
    const prepared = prepareScheduleSubmission(values, translations);
    if (!prepared) {
      showError(t("scheduleTitleRequired"));
      return;
    }
    if (new Date(values.endsAt).getTime() <= new Date(values.startsAt).getTime()) {
      showError(t("scheduleEndBeforeStart"));
      return;
    }
    if (rsvpEnabled && rsvpRoleIds.length === 0) {
      showError(t("scheduleRsvpRolesRequired"));
      return;
    }
    setPending(true);
    clearError();
    try {
      let result = await onSubmit(
        {
          ...prepared.values,
          publishAt: scheduledPublish ? prepared.values.publishAt : null,
          speakerUserIds: speakers.map((speaker) => speaker.userId),
          enterpriseIds,
          liveActivityAudience: prepared.values.liveActivityAudience === true,
          ...(!scheduleId && rsvpEnabled
            ? { rsvp: { enabled: true, kinds: [], roleIds: rsvpRoleIds } }
            : {}),
        },
        owners.map((owner) =>
          owner.userId !== null
            ? { userId: owner.userId }
            : { freeTextName: owner.freeTextName as string },
        ),
      );
      const saved = result;
      if (
        scheduleId &&
        rsvpStored &&
        (rsvpEnabled !== rsvpStored.enabled ||
          rsvpRoleIds.join() !== [...rsvpStored.roleIds].join())
      ) {
        try {
          await saveScheduleRsvp(scheduleId, rsvpStored, {
            enabled: rsvpEnabled,
            roleIds: rsvpRoleIds,
          });
        } catch {
          await onSaved?.(saved);
          alert(t("scheduleRsvpSaveError"));
          return;
        }
      }
      if (Object.keys(prepared.translations).length > 0) {
        try {
          result = await saveScheduleTranslations(result.id, prepared.translations);
        } catch {
          // The entry exists now: retrying from this form would create it again.
          // Close it on the saved entry and say what is missing.
          await onSaved?.(saved);
          alert(t("mobileStatesScheduleTranslationsError"));
          return;
        }
      }
      await onSaved?.(result);
    } catch (cause) {
      showError(scheduleSaveError(cause, t));
    } finally {
      setPending(false);
    }
  }

  const ambient = (
    <CrossFade
      render={(type) => (
        <>
          <ActivityBackdrop dark rich type={type} />
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
            <ActivityHero dark type={type} />
          </View>
        </>
      )}
      style={StyleSheet.absoluteFill}
      value={values.type}
    />
  );

  // Android's modal has no glass behind it, so its wash is solid.
  const sheetTint = activityTint(values.type, process.env.EXPO_OS === "ios" ? 0.6 : 1);

  const peopleLabel = t(
    companies.available ? "scheduleSpeakersCompanies" : "scheduleSpeakersLabel",
  );

  const sheets = (
    <>
      {descriptionOpen ? (
        <EditorScreen ambient={ambient} onClose={() => setDescriptionOpen(false)}>
          <DescriptionEditor
            ambient={ambient}
            menu={languageMenu}
            onChange={setDescription}
            onClose={() => setDescriptionOpen(false)}
            placeholder={t("scheduleDescriptionLabel")}
            value={descriptionValue}
          />
        </EditorScreen>
      ) : null}

      {sheet === "people" ? (
        <ListScreen
          ambient={ambient}
          tint={sheetTint}
          title={peopleLabel}
          onClose={() => setSheet(null)}
        >
          <SpeakersField speakers={speakers} onChange={setSpeakers} />
          <CompaniesField
            companies={companies}
            enterpriseIds={enterpriseIds}
            onChange={setEnterpriseIds}
          />
        </ListScreen>
      ) : null}

      {sheet === "staff" ? (
        <ListScreen
          ambient={ambient}
          tint={sheetTint}
          title={t("scheduleStaffInformation")}
          onClose={() => setSheet(null)}
        >
          <OwnersField owners={owners} onChange={setOwners} scheduleId={scheduleId} />
          <GlassSection>
            <FieldRow
              icon="person.crop.circle.badge.questionmark"
              label={t("scheduleContactNoteLabel")}
            >
              <TextInput
                accessibilityLabel={t("scheduleContactNoteLabel")}
                onChangeText={(contactNote) =>
                  setValues((current) => ({ ...current, contactNote: contactNote || null }))
                }
                placeholder={t("scheduleContactNoteLabel")}
                placeholderTextColor={BACKDROP_INK.tertiaryLabel}
                style={{
                  color: BACKDROP_INK.label,
                  flex: 1,
                  fontSize: type.body.fontSize,
                  minHeight: 44,
                }}
                value={values.contactNote ?? ""}
              />
            </FieldRow>
            <Separator inset={space.lg + FIELD_ICON_SLOT} />
            <FieldRow icon="note.text" label={t("scheduleNotesLabel")} top>
              <TextInput
                accessibilityLabel={t("scheduleNotesLabel")}
                multiline
                onChangeText={(notes) =>
                  setValues((current) => ({ ...current, notes: notes || null }))
                }
                placeholder={t("scheduleNotesLabel")}
                placeholderTextColor={BACKDROP_INK.tertiaryLabel}
                style={{
                  color: BACKDROP_INK.label,
                  flex: 1,
                  fontSize: type.body.fontSize,
                  lineHeight: 22,
                  minHeight: 80,
                  paddingTop: space.md,
                  textAlignVertical: "top",
                }}
                value={values.notes ?? ""}
              />
            </FieldRow>
          </GlassSection>
        </ListScreen>
      ) : null}

      {sheet === "audience" ? (
        <OptionSheet
          tint={sheetTint}
          icon="person.2"
          title={t("scheduleFilterAudience")}
          onClose={() => setSheet(null)}
        >
          <GlassSection>
            <RoleChoices
              roles={roles}
              selectedIds={audienceIds}
              onChange={(ids) =>
                setValues((current) => ({
                  ...current,
                  audiences: ids.map((id) => `role:${id}` as const),
                }))
              }
            />
          </GlassSection>
        </OptionSheet>
      ) : null}

      {sheet === "publishing" ? (
        <OptionSheet
          tint={sheetTint}
          icon="globe"
          title={t("schedulePublishingLabel")}
          onClose={() => setSheet(null)}
        >
          <ChoiceGroup>
            {[
              <ChoiceRow
                key="draft"
                label={t("scheduleDraftBadge")}
                selected={publishingState === "draft"}
                onPress={() => {
                  setScheduledPublish(false);
                  setValues((current) => ({ ...current, visibility: "hidden" }));
                }}
              />,
              <ChoiceRow
                key="scheduled"
                label={t("scheduleVisibilityScheduled")}
                selected={publishingState === "scheduled"}
                onPress={() => {
                  setScheduledPublish(true);
                  setValues((current) => ({
                    ...current,
                    visibility: "hidden",
                    publishAt: current.publishAt ?? new Date(Date.now() + 3_600_000).toISOString(),
                  }));
                }}
              />,
              publishingState === "scheduled" ? (
                <DateRow
                  key="publishAt"
                  label={t("schedulePublishAtLabel")}
                  onToggle={() => toggleDateRow("publish")}
                  open={openDateRow === "publish"}
                  onChange={(date) =>
                    setValues((current) => ({ ...current, publishAt: date.toISOString() }))
                  }
                  value={values.publishAt ? new Date(values.publishAt) : new Date()}
                />
              ) : null,
              <ChoiceRow
                key="shown"
                label={t("scheduleVisibilityShown")}
                selected={publishingState === "shown"}
                onPress={() => setValues((current) => ({ ...current, visibility: "shown" }))}
              />,
            ]}
          </ChoiceGroup>
          <GlassSection>
            <SwitchRow
              icon="bell.badge"
              label={t("scheduleLiveActivityLabel")}
              onChange={(liveActivityAudience) =>
                setValues((current) => ({ ...current, liveActivityAudience }))
              }
              value={values.liveActivityAudience === true}
            />
          </GlassSection>
        </OptionSheet>
      ) : null}

      {sheet === "attendance" ? (
        <OptionSheet
          tint={sheetTint}
          icon="person.crop.circle.badge.checkmark"
          title={t("scheduleAttendanceLabel")}
          onClose={() => setSheet(null)}
        >
          <GlassSection>
            <SwitchRow
              disabled={isMealActivityKind(values.type)}
              icon="wave.3.right"
              label={t("scheduleRequiresScanLabel")}
              onChange={(requiresScan) => setValues((current) => ({ ...current, requiresScan }))}
              value={isMealActivityKind(values.type) || values.requiresScan}
            />
          </GlassSection>
          <GlassSection>
            <SwitchRow
              icon="person.crop.circle.badge.checkmark"
              label={t("scheduleRsvpAsk")}
              onChange={(enabled) => {
                setRsvpEnabled(enabled);
                if (!enabled) setRsvpRoleIds([]);
              }}
              value={rsvpEnabled}
            />
            {rsvpEnabled ? (
              <RoleChoices
                follows
                roles={roles}
                selectedIds={rsvpRoleIds}
                onChange={setRsvpRoleIds}
              />
            ) : null}
          </GlassSection>
        </OptionSheet>
      ) : null}
    </>
  );

  return (
    <>
      <FormModalShell
        ambient={ambient}
        immersive
        notice={(top) =>
          error ? <ErrorToast error={error} onDismiss={dismissError} top={top} /> : null
        }
        visible={visible}
        onClose={onClose}
        onSave={() => void save()}
        pending={pending}
        placeholder={placeholder}
        sheetTint={sheetTint}
        title={scheduleId ? t("scheduleEdit") : t("scheduleAdd")}
      >
        {failure ? (
          <GlassSection>
            <FieldRow icon="exclamationmark.triangle.fill" label={failure}>
              <Text
                selectable
                style={{
                  ...type.subhead,
                  color: colors.onBackdropDestructive,
                  flex: 1,
                  paddingVertical: space.md,
                }}
              >
                {failure}
              </Text>
            </FieldRow>
          </GlassSection>
        ) : null}
        <GlassSection>
          <View style={{ alignItems: "flex-start", flexDirection: "row", paddingRight: space.sm }}>
            <TextInput
              accessibilityLabel={t("scheduleTitleLabel")}
              multiline
              onChangeText={setTitle}
              scrollEnabled={false}
              placeholder={t("scheduleTitleLabel")}
              placeholderTextColor={BACKDROP_INK.tertiaryLabel}
              style={{
                color: BACKDROP_INK.label,
                flex: 1,
                fontSize: type.title.fontSize,
                fontWeight: "700",
                lineHeight: type.title.lineHeight,
                minHeight: 64,
                padding: space.lg,
              }}
              value={titleValue}
            />
            {languageMenu}
          </View>
        </GlassSection>

        <GlassSection>
          <DateRow
            label={t("scheduleStartsAtLabel")}
            marker="start"
            onToggle={() => toggleDateRow("start")}
            open={openDateRow === "start"}
            onChange={changeStart}
            value={new Date(values.startsAt)}
          />
          <Separator inset={space.lg + TIMELINE_RAIL} />
          <DateRow
            label={t("scheduleEndsAtLabel")}
            marker="end"
            onToggle={() => toggleDateRow("end")}
            open={openDateRow === "end"}
            minimumDate={new Date(values.startsAt)}
            onChange={(date) =>
              setValues((current) => ({ ...current, endsAt: date.toISOString() }))
            }
            timeOnly={eventDayKey(values.startsAt) === eventDayKey(values.endsAt)}
            value={new Date(values.endsAt)}
          />
        </GlassSection>

        <GlassSection>
          <FieldRow icon="location" label={t("scheduleLocationLabel")}>
            <TextInput
              accessibilityLabel={t("scheduleLocationLabel")}
              onChangeText={(location) =>
                setValues((current) => ({ ...current, location: location || null }))
              }
              placeholder={t("scheduleLocationLabel")}
              placeholderTextColor={BACKDROP_INK.tertiaryLabel}
              style={{
                color: BACKDROP_INK.label,
                flex: 1,
                fontSize: type.body.fontSize,
                paddingVertical: space.md,
              }}
              value={values.location ?? ""}
            />
          </FieldRow>
          <Separator inset={space.lg + FIELD_ICON_SLOT} />
          <OptionRow
            icon="note.text"
            label={t("scheduleDescriptionLabel")}
            muted={!descriptionValue}
            onPress={() => setDescriptionOpen(true)}
            value={plainPreview(descriptionValue)}
          />
        </GlassSection>

        <GlassSection title={t("scheduleOptionsHeading")}>
          <MenuOptionRow
            actions={ACTIVITY_KINDS.map((kind) => ({
              id: kind,
              title: scheduleTypeLabel(kind, t),
              state: values.type === kind ? ("on" as const) : ("off" as const),
            }))}
            icon="sparkles"
            label={t("scheduleTypeLabel")}
            onSelect={(id) =>
              setValues((current) => {
                const type = id as ActivityKind;
                return {
                  ...current,
                  type,
                  requiresScan: isMealActivityKind(type) || current.requiresScan,
                };
              })
            }
            value={scheduleTypeLabel(values.type, t)}
          />
          <Separator inset={space.lg + FIELD_ICON_SLOT} />
          <OptionRow
            icon="person.2"
            label={t("scheduleFilterAudience")}
            onPress={() => setSheet("audience")}
            value={roleNames(audienceIds) || t("scheduleAudienceEveryone")}
          />
          <Separator inset={space.lg + FIELD_ICON_SLOT} />
          <OptionRow
            icon="globe"
            label={t("schedulePublishingLabel")}
            onPress={() => setSheet("publishing")}
            value={publishingLabel}
          />
          <Separator inset={space.lg + FIELD_ICON_SLOT} />
          <OptionRow
            icon="person.crop.circle.badge.checkmark"
            label={t("scheduleAttendanceLabel")}
            onPress={() => setSheet("attendance")}
            value={[
              rsvpEnabled ? "RSVP" : null,
              isMealActivityKind(values.type) || values.requiresScan ? "QR" : null,
            ]
              .filter(Boolean)
              .join(", ")}
          />
          <Separator inset={space.lg + FIELD_ICON_SLOT} />
          <OptionRow
            icon="mic"
            label={peopleLabel}
            onPress={() => setSheet("people")}
            value={firstAndMore([
              ...speakers.map((speaker) => speaker.name),
              ...chosenCompanies(companies.options, enterpriseIds).map((company) => company.name),
            ])}
          />
          <Separator inset={space.lg + FIELD_ICON_SLOT} />
          <OptionRow
            icon="person.badge.key.fill"
            label={t("scheduleStaffInformation")}
            onPress={() => setSheet("staff")}
            value={
              firstAndMore(owners.map(ownerName)) ??
              values.contactNote ??
              plainPreview(values.notes ?? "")
            }
          />
        </GlassSection>

        {scheduleId && onDeleted ? (
          <PressableFeedback
            accessibilityRole="button"
            accessibilityState={{ disabled: pending }}
            disabled={pending}
            feedback="opacity"
            onPress={() => confirmDelete(scheduleId)}
            style={{
              alignItems: "center",
              alignSelf: "center",
              justifyContent: "center",
              minHeight: 44,
              paddingHorizontal: space.xl,
            }}
          >
            <Text style={{ ...type.body, color: colors.onBackdropDestructive }}>
              {t("scheduleDelete")}
            </Text>
          </PressableFeedback>
        ) : null}
      </FormModalShell>
      {sheets}
    </>
  );
}

/** Every publicly visible role as a checkable row; `roles` is null while they load. */
function RoleChoices({
  roles,
  selectedIds,
  onChange,
  follows,
}: {
  /** The rows continue a card, under the control that revealed them. */
  follows?: boolean;
  roles: { id: number; name: string }[] | null;
  selectedIds: number[];
  onChange: (ids: number[]) => void;
}) {
  if (!roles || roles.length === 0) return null;
  return (
    <ChoiceRows follows={follows}>
      {roles.map((role) => (
        <ChoiceRow
          key={role.id}
          label={role.name}
          multiple
          selected={selectedIds.includes(role.id)}
          onPress={() =>
            onChange(
              selectedIds.includes(role.id)
                ? selectedIds.filter((id) => id !== role.id)
                : [...selectedIds, role.id],
            )
          }
        />
      ))}
    </ChoiceRows>
  );
}

/** Negative, decrementing — real owner ids from the API are always positive. */
let nextLocalOwnerId = -1;

const ownerName = (owner: ScheduleOwner) =>
  owner.freeTextName ??
  ([owner.name, owner.surname].filter(Boolean).join(" ").trim() || owner.email || "");

/**
 * Responsible-person picker. In create mode there's no `scheduleId` yet, so additions/removals
 * just mutate local state; the caller assigns the owners after the item is created. In edit mode
 * each change hits the owner endpoints immediately (mirrors the web admin table's picker). A
 * person without an account is added by typing the name.
 */
function OwnersField({
  owners,
  onChange,
  scheduleId,
}: {
  owners: ScheduleOwner[];
  onChange: (owners: ScheduleOwner[]) => void;
  scheduleId?: number;
}) {
  const { t } = useLocale();
  const source = useMemo(
    () => ({
      type: "search" as const,
      search: async (query: string) =>
        (await fetchScheduleOwnerCandidates(query)).map(personEntity),
    }),
    [],
  );
  const items: PickerEntity[] = owners.map((owner) =>
    owner.userId !== null
      ? personEntity({
          id: owner.userId,
          email: owner.email,
          name: owner.name,
          surname: owner.surname,
        })
      : {
          key: `text:${owner.id}`,
          kind: "text",
          name: ownerName(owner),
          detail: t("pickerNotInHackos"),
        },
  );

  async function add(entity: PickerEntity) {
    if (entity.userId === undefined || owners.some((owner) => owner.userId === entity.userId))
      return;
    if (scheduleId) {
      const created = await addScheduleOwner(scheduleId, { userId: entity.userId });
      onChange([...owners, created]);
    } else {
      const [name, ...rest] = entity.name.split(" ");
      onChange([
        ...owners,
        {
          id: nextLocalOwnerId--,
          userId: entity.userId,
          name: name ?? null,
          surname: rest.join(" ") || null,
          email: entity.detail ?? undefined,
          freeTextName: null,
        },
      ]);
    }
  }

  async function addText(name: string) {
    if (scheduleId) {
      const created = await addScheduleOwner(scheduleId, { freeTextName: name });
      onChange([...owners, created]);
    } else {
      onChange([
        ...owners,
        { id: nextLocalOwnerId--, userId: null, name: null, surname: null, freeTextName: name },
      ]);
    }
  }

  async function remove(entity: PickerEntity) {
    const owner = owners.find((candidate, index) => items[index]?.key === entity.key && candidate);
    if (!owner) return;
    if (scheduleId && owner.id > 0) await removeScheduleOwner(scheduleId, owner.id);
    onChange(owners.filter((candidate) => candidate.id !== owner.id));
  }

  return (
    <EntityPicker
      title={t("scheduleOwnersLabel")}
      addLabel={t("pickerAddCoordinator")}
      searchPlaceholder={t("scheduleOwnerSearchPlaceholder")}
      items={items}
      source={source}
      onAdd={add}
      onAddText={addText}
      onRemove={remove}
      emptyLabel={t("scheduleOwnersEmpty")}
    />
  );
}
