import {
  ACTIVITY_KINDS,
  type ActivityKind,
  isMealActivityKind,
} from "@hackos/shared/activity-kinds";
import type { Language } from "@hackos/shared/locale";
import { plainPreview } from "@hackos/shared/markdown-edit";
import {
  moveScheduleText,
  roleAudienceId,
  type ScheduleFormTexts,
  writtenLanguages,
} from "@hackos/shared/schedule-form";
import { filledLanguages, missingLanguages } from "@hackos/shared/translation";
import {
  type ComponentProps,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { StyleSheet, Text, View } from "react-native";
import { ActivityBackdrop, ActivityHero, activityTint } from "@/components/activity-hero";
import { CheckRow } from "@/components/check-row";
import { CrossFade } from "@/components/cross-fade";
import { DateTimeField, DateTimeValueRow } from "@/components/date-time-field";
import { EntityPicker, type PickerEntity, personEntity } from "@/components/entity-picker";
import { ErrorToast, type FormError } from "@/components/error-toast";
import { BACKDROP_INK, useInk } from "@/components/form-ink";
import { FormModalShell } from "@/components/form-modal-sections";
import { InkTextInput } from "@/components/ink-text-input";
import { ActionButton, Section, Separator } from "@/components/native-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import {
  ChoiceGroup,
  ChoiceRows,
  DescriptionEditor,
  EditorScreen,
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
import { TitleInput } from "@/components/title-input";
import { TranslationReviewSheet } from "@/components/translation-review-sheet";
import { alert } from "@/lib/alert";
import { showError as toastFailure } from "@/lib/error-toast";
import { eventDayKey } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import {
  type AdminScheduleItem,
  addScheduleOwner,
  deleteScheduleItem,
  fetchScheduleAudienceRoles,
  fetchScheduleOwnerCandidates,
  fetchScheduleRsvp,
  removeScheduleOwner,
  type ScheduleInput,
  type ScheduleOwner,
  type ScheduleRsvpSettings,
  type ScheduleSubmission,
  type ScheduleTranslations,
  saveScheduleRsvp,
  saveScheduleTranslations,
  scheduleTypeLabel,
} from "@/lib/schedule";
import { prepareScheduleSubmission, scheduleSaveError } from "@/lib/schedule-save";
import { fetchTranslationAvailability, type ReviewText, useTextEdits } from "@/lib/translations";
import { useRead } from "@/lib/use-read";
import { radius, space, type } from "@/theme";

type OptionSheetKind = "audience" | "publishing" | "attendance" | "people" | "staff";

const firstAndMore = (names: string[]) =>
  names.length > 1 ? `${names[0]} +${names.length - 1}` : names[0];

const CONTENT_FIELD_LABELS = {
  title: "scheduleTitleLabel",
  description: "scheduleDescriptionLabel",
  location: "scheduleLocationLabel",
} as const;
type ContentField = keyof typeof CONTENT_FIELD_LABELS;

const ICON_COLUMN = 20;
const TITLE_LINE = 64;
const TIMELINE_RAIL = ICON_COLUMN + space.md;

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

const FIELD_ICON_SLOT = ICON_COLUMN + space.md;

function IconField({
  icon,
  top = false,
  children,
}: {
  icon: ComponentProps<typeof SymbolView>["name"];
  top?: boolean;
  children: ReactNode;
}) {
  const ink = useInk();
  return (
    <View
      accessible={false}
      style={{
        alignItems: top ? "flex-start" : "center",
        flexDirection: "row",
        gap: space.md,
        minHeight: 50,
        paddingHorizontal: space.lg,
      }}
    >
      <View
        style={{ alignItems: "center", height: 44, justifyContent: "center", width: ICON_COLUMN }}
      >
        <SymbolView accessible={false} name={icon} size={20} tintColor={ink.secondaryLabel} />
      </View>
      <View style={{ alignItems: top ? "flex-start" : "center", flex: 1, flexDirection: "row" }}>
        {children}
      </View>
    </View>
  );
}

function languageTag(language: Language, t: ReturnType<typeof useLocale>["t"]): string {
  return t(language === "es" ? "spanishTag" : language === "gl" ? "galicianTag" : "englishTag");
}

function emptyForm(titleLanguage: Language): ScheduleInput {
  const now = new Date();
  const startsAt = new Date(now);
  startsAt.setMinutes(0, 0, 0);
  const endsAt = new Date(startsAt.getTime() + 60 * 60_000);
  return {
    title: "",
    description: null,
    titleLanguage,
    locationI18n: { en: "", es: "", gl: "" },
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
 * H50: title/description are in the viewer's language, blank when untranslated, never another
 * language under the wrong label.
 */
/** H50 */
export { scheduleItemToForm, scheduleItemToTranslations } from "@hackos/shared/schedule-form";

/** H59 3c: same fields and validation as the web app's ScheduleFormModal. */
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
  initial?: ScheduleInput;
  /**
   * H50: already resolved to the viewer's language, so the original language arrives as a
   * translation.
   */
  initialTranslations?: ScheduleTranslations;
  scheduleId?: number;
  initialOwners?: ScheduleOwner[];
  initialSpeakers?: SpeakerEntry[];
  initialEnterpriseIds?: number[];
  onSubmit: (
    values: ScheduleSubmission,
    pendingOwners: ({ userId: number } | { freeTextName: string })[],
  ) => Promise<AdminScheduleItem>;
  onSaved?: (item: AdminScheduleItem) => void | Promise<void>;
  onDeleted?: (id: number) => void;
}) {
  const { t, language } = useLocale();
  const [values, setValues] = useState<ScheduleInput>(initial ?? emptyForm(language));
  const [owners, setOwners] = useState<ScheduleOwner[]>(initialOwners ?? []);
  const [speakers, setSpeakers] = useState<SpeakerEntry[]>(initialSpeakers ?? []);
  const [enterpriseIds, setEnterpriseIds] = useState<number[]>(initialEnterpriseIds ?? []);
  const [scheduledPublish, setScheduledPublish] = useState(Boolean(initial?.publishAt));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<FormError | null>(null);
  const dismissError = useCallback(() => setError(null), []);
  // H50 extension: staged locally so translations can be filled in before
  // the item even exists — persisted right after create/update below.
  const [translations, setTranslations] = useState<ScheduleTranslations>(initialTranslations ?? {});
  const [translateAvailable, setTranslateAvailable] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [editLanguage, setEditLanguage] = useState<Language>(values.titleLanguage);
  const [sheet, setSheet] = useState<OptionSheetKind | null>(null);
  const companies = useCompanies();
  const [descriptionOpen, setDescriptionOpen] = useState(false);
  const [openDateRow, setOpenDateRow] = useState<"start" | "end" | "publish" | null>(null);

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
    language,
  });
  initialRef.current = {
    initial,
    initialOwners,
    initialSpeakers,
    initialEnterpriseIds,
    initialTranslations,
    language,
  };
  /** The texts it opened with, to tell the API which ones are gone. */
  const opened = useRef<ScheduleFormTexts<ScheduleInput> | undefined>(undefined);
  const ready = visible && !placeholder;
  useEffect(() => {
    if (!ready) return;
    const start = initialRef.current;
    const startValues = start.initial ?? emptyForm(start.language);
    opened.current = { values: startValues, translations: start.initialTranslations ?? {} };
    setValues(startValues);
    setOwners(start.initialOwners ?? []);
    setSpeakers(start.initialSpeakers ?? []);
    setEnterpriseIds(start.initialEnterpriseIds ?? []);
    setScheduledPublish(Boolean(start.initial?.publishAt));
    setRsvpEnabled(false);
    setRsvpRoleIds([]);
    setRsvpStored(null);
    setTranslations(start.initialTranslations ?? {});
    setEditLanguage(startValues.titleLanguage);
    setSheet(null);
    setReviewing(false);
    setDescriptionOpen(false);
    setError(null);
  }, [ready]);

  const roleRead = useRead(ready ? fetchScheduleAudienceRoles : null, setRoles);
  const readRsvp = useCallback(() => fetchScheduleRsvp(scheduleId as number), [scheduleId]);
  const rsvpRead = useRead(ready && scheduleId ? readRsvp : null, (settings) => {
    setRsvpStored(settings);
    setRsvpEnabled(settings.enabled);
    setRsvpRoleIds(settings.roleIds);
  });
  const translateRead = useRead(
    visible ? fetchTranslationAvailability : null,
    setTranslateAvailable,
  );
  const failedRead = [roleRead, rsvpRead, translateRead, companies.read].find((read) => read.error);

  const read = (language: Language, field: ContentField) =>
    (field === "location"
      ? values.locationI18n[language]
      : language === values.titleLanguage
        ? values[field]
        : translations[language]?.[field]) ?? "";
  function write(language: Language, field: ContentField, text: string) {
    if (field === "location")
      setValues((current) => ({
        ...current,
        locationI18n: { ...current.locationI18n, [language]: text },
      }));
    else if (language === values.titleLanguage)
      setValues((current) => ({
        ...current,
        [field]: field === "description" ? text || null : text,
      }));
    else
      setTranslations((current) => ({
        ...current,
        [language]: { ...current[language], [field]: text },
      }));
  }
  const titleValue = read(editLanguage, "title");
  const descriptionValue = read(editLanguage, "description");
  const edits = useTextEdits();
  const setTitle = (title: string) => {
    edits.mark("title", editLanguage, titleValue, title);
    write(editLanguage, "title", title);
  };
  const setDescription = (description: string) => {
    edits.mark("description", editLanguage, descriptionValue, description);
    write(editLanguage, "description", description);
  };
  const locationValue = read(editLanguage, "location");
  const setLocation = (location: string) => {
    edits.mark("location", editLanguage, locationValue, location);
    write(editLanguage, "location", location);
  };
  const reviewText = (field: ContentField) => ({
    key: field,
    label: t(CONTENT_FIELD_LABELS[field]),
    values: { es: read("es", field), gl: read("gl", field), en: read("en", field) },
    detectSource: true,
  });
  const titleText = reviewText("title");
  const locationText = reviewText("location");
  const descriptionText = reviewText("description");
  const reviewTexts = [titleText, locationText, descriptionText];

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
  const form = { values, translations };
  // Owners of a saved activity are written as they are picked: only a new one can lose them.
  const input = JSON.stringify([
    values,
    translations,
    scheduleId ? [] : owners,
    speakers,
    enterpriseIds,
    scheduledPublish,
    rsvpEnabled,
    rsvpRoleIds,
  ]);
  const start = opened.current;
  const dirty =
    ready &&
    start !== undefined &&
    input !==
      JSON.stringify([
        start.values,
        start.translations,
        scheduleId ? [] : (initialOwners ?? []),
        initialSpeakers ?? [],
        initialEnterpriseIds ?? [],
        Boolean(start.values.publishAt),
        rsvpStored?.enabled ?? false,
        rsvpStored?.roleIds ?? [],
      ]);
  function moveText(to: Language) {
    const moved = moveScheduleText(form, editLanguage, to);
    setValues(moved.values);
    setTranslations(moved.translations);
    setEditLanguage(to);
  }
  const languageMenu = (text: ReviewText) => (
    <LanguageMenu
      field={text.label}
      missing={missingLanguages(text.values)}
      current={editLanguage}
      modified={edits.isEdited(text)}
      onSelect={setEditLanguage}
      onTranslate={translateAvailable ? () => setReviewing(true) : undefined}
      tag={(language) => languageTag(language, t)}
      translateEnabled={reviewTexts.some((text) => filledLanguages(text.values).length > 0)}
      translateLabel={t("translateAll")}
      move={{ written: writtenLanguages(form), onMove: moveText }}
    />
  );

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
  }

  async function remove(id: number) {
    setPending(true);
    setError(null);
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
    alert(t("scheduleDeleteConfirmTitle"), t("cantBeUndone"), [
      { text: t("cancel"), style: "cancel" },
      { text: t("scheduleDelete"), style: "destructive", onPress: () => void remove(id) },
    ]);
  }

  async function save() {
    const prepared = prepareScheduleSubmission(
      values,
      translations,
      scheduleId ? opened.current : undefined,
    );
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
    setError(null);
    try {
      let result = await onSubmit(
        {
          ...prepared.values,
          publishAt: scheduledPublish ? prepared.values.publishAt : null,
          speakerUserIds: speakers.map((speaker) => speaker.userId),
          enterpriseIds,
          liveActivityAudience: prepared.values.liveActivityAudience === true,
          ...(scheduleId ? { translations: prepared.changes } : {}),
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
          toastFailure(t("scheduleRsvpSaveError"));
          return;
        }
      }
      if (!scheduleId && Object.keys(prepared.translations).length > 0) {
        try {
          result = await saveScheduleTranslations(result.id, prepared.translations);
        } catch {
          // The entry exists now: retrying from this form would create it again.
          // Close it on the saved entry and say what is missing.
          await onSaved?.(saved);
          toastFailure(t("mobileStatesScheduleTranslationsError"));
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
  const sheetTint = activityTint(values.type);

  const peopleLabel = t(
    companies.available ? "scheduleSpeakersCompanies" : "scheduleSpeakersLabel",
  );

  const sheets = (
    <>
      {reviewing ? (
        <TranslationReviewSheet
          keepsWritten
          texts={edits.planAll(reviewTexts)}
          drafts={edits.drafts}
          tint={sheetTint}
          onApply={(approved) => {
            for (const { key, target, text } of approved) write(target, key as ContentField, text);
            edits.approved(approved);
          }}
          onClose={() => setReviewing(false)}
        />
      ) : null}
      {descriptionOpen ? (
        <EditorScreen ambient={ambient} onClose={() => setDescriptionOpen(false)}>
          <DescriptionEditor
            menu={languageMenu(descriptionText)}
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
          <SpeakersField
            speakers={speakers}
            onChange={setSpeakers}
            guests={values.guestSpeakers ?? []}
            onGuestsChange={(guestSpeakers) =>
              setValues((current) => ({ ...current, guestSpeakers }))
            }
          />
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
          <Section>
            <IconField icon="person.crop.circle.badge.questionmark">
              <InkTextInput
                accessibilityLabel={t("scheduleContactNoteLabel")}
                onChangeText={(contactNote) =>
                  setValues((current) => ({ ...current, contactNote: contactNote || null }))
                }
                placeholder={t("scheduleContactNoteLabel")}
                style={{
                  color: BACKDROP_INK.label,
                  flex: 1,
                  fontSize: type.body.fontSize,
                  minHeight: 44,
                }}
                value={values.contactNote ?? ""}
              />
            </IconField>
            <Separator inset={space.lg + FIELD_ICON_SLOT} />
            <IconField icon="note.text" top>
              <InkTextInput
                accessibilityLabel={t("scheduleNotesLabel")}
                multiline
                onChangeText={(notes) =>
                  setValues((current) => ({ ...current, notes: notes || null }))
                }
                placeholder={t("scheduleNotesLabel")}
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
            </IconField>
          </Section>
        </ListScreen>
      ) : null}

      {sheet === "audience" ? (
        <OptionSheet
          tint={sheetTint}
          title={t("scheduleFilterAudience")}
          onClose={() => setSheet(null)}
        >
          <Section>
            <RoleChoices
              roles={roles}
              read={roleRead}
              selectedIds={audienceIds}
              onChange={(ids) =>
                setValues((current) => ({
                  ...current,
                  audiences: ids.map((id) => `role:${id}` as const),
                }))
              }
            />
          </Section>
        </OptionSheet>
      ) : null}

      {sheet === "publishing" ? (
        <OptionSheet
          tint={sheetTint}
          title={t("schedulePublishingLabel")}
          onClose={() => setSheet(null)}
        >
          <ChoiceGroup>
            {[
              <CheckRow
                role="radio"
                key="draft"
                label={t("scheduleDraftBadge")}
                selected={publishingState === "draft"}
                onPress={() => {
                  setScheduledPublish(false);
                  setValues((current) => ({ ...current, visibility: "hidden" }));
                }}
              />,
              <CheckRow
                role="radio"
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
              <CheckRow
                role="radio"
                key="shown"
                label={t("scheduleVisibilityShown")}
                selected={publishingState === "shown"}
                onPress={() => setValues((current) => ({ ...current, visibility: "shown" }))}
              />,
            ]}
          </ChoiceGroup>
          <Section>
            <SwitchRow
              icon="bell.badge"
              label={t("scheduleLiveActivityLabel")}
              onChange={(liveActivityAudience) =>
                setValues((current) => ({ ...current, liveActivityAudience }))
              }
              value={values.liveActivityAudience === true}
            />
          </Section>
        </OptionSheet>
      ) : null}

      {sheet === "attendance" ? (
        <OptionSheet
          tint={sheetTint}
          title={t("scheduleAttendanceLabel")}
          onClose={() => setSheet(null)}
        >
          <Section>
            <SwitchRow
              disabled={isMealActivityKind(values.type)}
              icon="wave.3.right"
              label={t("scheduleRequiresScanLabel")}
              onChange={(requiresScan) => setValues((current) => ({ ...current, requiresScan }))}
              value={isMealActivityKind(values.type) || values.requiresScan}
            />
          </Section>
          <Section>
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
                read={roleRead}
                selectedIds={rsvpRoleIds}
                onChange={setRsvpRoleIds}
              />
            ) : null}
          </Section>
        </OptionSheet>
      ) : null}
    </>
  );

  return (
    <>
      <FormModalShell
        dirty={dirty}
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
        {failedRead?.error ? (
          <RequestFeedback error={failedRead.error} onRetry={failedRead.retry} />
        ) : null}
        <Section>
          <View style={{ alignItems: "flex-start", flexDirection: "row", paddingRight: space.lg }}>
            <TitleInput
              accessibilityLabel={t("scheduleTitleLabel")}
              multiline
              onChangeText={setTitle}
              scrollEnabled={false}
              placeholder={t("scheduleTitleLabel")}
              style={{
                color: BACKDROP_INK.label,
                flex: 1,
                minHeight: TITLE_LINE,
                padding: space.lg,
              }}
              value={titleValue}
            />
            <View testID="title-language" style={{ height: TITLE_LINE, justifyContent: "center" }}>
              {languageMenu(titleText)}
            </View>
          </View>
        </Section>

        <Section>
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
        </Section>

        <Section>
          <IconField icon="location">
            <InkTextInput
              accessibilityLabel={t("scheduleLocationLabel")}
              maxLength={300}
              multiline
              scrollEnabled={false}
              submitBehavior="blurAndSubmit"
              onChangeText={setLocation}
              placeholder={t("scheduleLocationLabel")}
              style={{
                color: BACKDROP_INK.label,
                flex: 1,
                fontSize: type.body.fontSize,
                paddingVertical: space.md,
              }}
              value={locationValue}
            />
            {languageMenu(locationText)}
          </IconField>
          <Separator inset={space.lg + FIELD_ICON_SLOT} />
          <OptionRow
            icon="note.text"
            label={t("scheduleDescriptionLabel")}
            muted={!descriptionValue}
            onPress={() => setDescriptionOpen(true)}
            value={plainPreview(descriptionValue)}
          />
        </Section>

        <Section title={t("scheduleOptionsHeading")}>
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
              ...(values.guestSpeakers ?? []),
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
        </Section>

        {scheduleId && onDeleted ? (
          <ActionButton
            destructive
            label={t("scheduleDelete")}
            disabled={pending}
            onPress={() => confirmDelete(scheduleId)}
            style={{ alignSelf: "center" }}
          />
        ) : null}
      </FormModalShell>
      {sheets}
    </>
  );
}

/** `roles` is null until `read` answers. */
function RoleChoices({
  roles,
  read,
  selectedIds,
  onChange,
  follows,
}: {
  follows?: boolean;
  roles: { id: number; name: string }[] | null;
  read: { error: Error | null; retry: () => Promise<void> };
  selectedIds: number[];
  onChange: (ids: number[]) => void;
}) {
  const { t } = useLocale();
  const ink = useInk();
  if (!roles)
    return (
      <View testID="roles-status" style={{ padding: space.md }}>
        <RequestFeedback compact loading={!read.error} error={read.error} onRetry={read.retry} />
      </View>
    );
  if (roles.length === 0)
    return (
      <Text style={{ ...type.body, color: ink.secondaryLabel, padding: space.lg }}>
        {t("noRoles")}
      </Text>
    );
  return (
    <ChoiceRows follows={follows}>
      {roles.map((role) => (
        <CheckRow
          key={role.id}
          label={role.name}
          role="checkbox"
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

/** Negative: real owner ids are positive. */
let nextLocalOwnerId = -1;

const ownerName = (owner: ScheduleOwner) =>
  owner.freeTextName ??
  ([owner.name, owner.surname].filter(Boolean).join(" ").trim() || owner.email || "");

/**
 * Without a `scheduleId` (create), owners stay local until the item exists; on edit each change
 * hits the endpoints at once.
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
