import {
  ACTIVITY_KINDS,
  type ActivityKind,
  isMealActivityKind,
} from "@hackos/shared/activity-kinds";
import type { Language } from "@hackos/shared/locale";
import { type ComponentProps, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { type ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { MenuView } from "@/components/app-menu";
import { DateTimeField } from "@/components/date-time-field";
import { EntityPicker, type PickerEntity, personEntity } from "@/components/entity-picker";
import { FormModalShell, FormModalTranslationsDisclosure } from "@/components/form-modal-sections";
import { Section, Separator, ToggleRow } from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import {
  CompaniesField,
  type SpeakerEntry,
  SpeakersField,
} from "@/components/schedule-links-fields";
import { SymbolView } from "@/components/symbol";
import { alert } from "@/lib/alert";
import { useLocale } from "@/lib/i18n";
import {
  type AdminScheduleItem,
  addScheduleOwner,
  fetchScheduleOwnerCandidates,
  fetchScheduleTranslateAvailability,
  removeScheduleOwner,
  SCHEDULE_AUDIENCES,
  type ScheduleAudience,
  type ScheduleInput,
  type ScheduleOwner,
  type ScheduleTranslations,
  saveScheduleTranslations,
  scheduleTypeLabel,
  translateScheduleContent,
} from "@/lib/schedule";
import { prepareScheduleSubmission, scheduleSaveError } from "@/lib/schedule-save";
import { colors, radius, space, type } from "@/theme";

const LANGUAGES: Language[] = ["es", "gl", "en"];

/** A label with its control at the trailing edge, as Calendar lays out Starts, Ends and Repeat. */
function InlineRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View
      style={{
        alignItems: "center",
        flexDirection: "row",
        gap: space.md,
        minHeight: 56,
        paddingHorizontal: space.lg,
      }}
    >
      <Text style={{ color: colors.label, fontSize: type.callout.fontSize }}>{label}</Text>
      <View
        style={{ alignItems: "center", flex: 1, flexDirection: "row", justifyContent: "flex-end" }}
      >
        {children}
      </View>
    </View>
  );
}

/** Width of the leading icon column of a form row, so separators start at the text. */
const FIELD_ICON_SLOT = 28 + space.md;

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
      <View style={{ alignItems: "center", height: 44, justifyContent: "center", width: 28 }}>
        <SymbolView accessible={false} name={icon} size={20} tintColor={colors.accent} />
      </View>
      {stacked ? (
        <View style={{ flex: 1, gap: space.sm }}>
          <Text style={{ color: colors.secondaryLabel, fontSize: type.footnote.fontSize }}>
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

function audienceLabel(audience: ScheduleAudience, t: ReturnType<typeof useLocale>["t"]): string {
  switch (audience) {
    case "participant":
      return t("scheduleAudienceParticipant");
    case "sponsor":
      return t("scheduleAudienceSponsor");
    case "mentor":
      return t("scheduleAudienceMentor");
  }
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
    // New items default to reaching participants — staff-only (empty) is an
    // explicit opt-out, not the common case.
    audiences: ["participant"],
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
}) {
  const { t, language: accountLanguage } = useLocale();
  const [values, setValues] = useState<ScheduleInput>(initial ?? emptyForm());
  const [owners, setOwners] = useState<ScheduleOwner[]>(initialOwners ?? []);
  const [moreOpen, setMoreOpen] = useState(
    Boolean(
      initial?.notes ||
        initial?.contactNote ||
        initialSpeakers?.length ||
        initialEnterpriseIds?.length,
    ),
  );
  const [speakers, setSpeakers] = useState<SpeakerEntry[]>(initialSpeakers ?? []);
  const [enterpriseIds, setEnterpriseIds] = useState<number[]>(initialEnterpriseIds ?? []);
  const [scheduledPublish, setScheduledPublish] = useState(Boolean(initial?.publishAt));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  // H50 extension: staged locally so translations can be filled in before
  // the item even exists — persisted right after create/update below.
  const [translations, setTranslations] = useState<ScheduleTranslations>(initialTranslations ?? {});
  const [translateAvailable, setTranslateAvailable] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translationsOpen, setTranslationsOpen] = useState(false);
  // An item with no audience tag is staff-only, full stop — visibility/publishAt
  // describe when a *tagged* audience gets to see an item, so they're meaningless
  // (and the API silently forces them back to hidden/null) without one (H59 follow-up).
  const hasAudience = (values.audiences ?? []).length > 0;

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
    setMoreOpen(
      Boolean(
        start.initial?.notes ||
          start.initial?.contactNote ||
          start.initialSpeakers?.length ||
          start.initialEnterpriseIds?.length,
      ),
    );
    setEnterpriseIds(start.initialEnterpriseIds ?? []);
    setScheduledPublish(Boolean(start.initial?.publishAt));
    setTranslations(start.initialTranslations ?? {});
    setTranslationsOpen(false);
    setError(null);
  }, [ready]);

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
    setError(null);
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
    setError(message);
    // The form is long: bring the message into view instead of leaving it
    // below the fold.
    scrollRef.current?.scrollTo({ y: 0, animated: true });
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
    setPending(true);
    setError(null);
    try {
      let result = await onSubmit(
        {
          ...prepared.values,
          publishAt: scheduledPublish ? prepared.values.publishAt : null,
          speakerUserIds: speakers.map((speaker) => speaker.userId),
          enterpriseIds,
          // #966: only an item with an audience can show it a Live Activity.
          liveActivityAudience:
            (prepared.values.audiences ?? []).length > 0 &&
            prepared.values.liveActivityAudience === true,
        },
        owners.map((owner) =>
          owner.userId !== null
            ? { userId: owner.userId }
            : { freeTextName: owner.freeTextName as string },
        ),
      );
      const saved = result;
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

  return (
    <FormModalShell
      visible={visible}
      onClose={onClose}
      onSave={() => void save()}
      pending={pending}
      placeholder={placeholder}
      scrollRef={scrollRef}
      title={scheduleId ? t("scheduleEdit") : t("scheduleAdd")}
    >
      {error ? (
        <View
          accessibilityLiveRegion="assertive"
          accessibilityRole="alert"
          style={{
            backgroundColor: colors.destructiveSurface,
            borderCurve: "continuous",
            borderRadius: radius.control,
            padding: 14,
          }}
        >
          <Text
            selectable
            style={{ color: colors.onDestructiveSurface, fontSize: type.subhead.fontSize }}
          >
            {error}
          </Text>
        </View>
      ) : null}

      <Section title={languageTag(accountLanguage, t)}>
        <TextInput
          accessibilityLabel={t("scheduleTitleLabel")}
          onChangeText={(title) => setValues((current) => ({ ...current, title }))}
          placeholder={t("scheduleTitleLabel")}
          placeholderTextColor={colors.tertiaryLabel}
          returnKeyType="next"
          style={{
            color: colors.label,
            fontSize: type.title3.fontSize,
            fontWeight: "600",
            paddingHorizontal: space.lg,
            paddingVertical: space.lg,
          }}
          value={values.title}
        />
      </Section>

      <Section>
        <TextInput
          accessibilityLabel={t("scheduleDescriptionLabel")}
          multiline
          onChangeText={(description) =>
            setValues((current) => ({ ...current, description: description || null }))
          }
          placeholder={t("scheduleDescriptionLabel")}
          placeholderTextColor={colors.tertiaryLabel}
          style={{
            color: colors.label,
            fontSize: type.callout.fontSize,
            lineHeight: 22,
            minHeight: 96,
            padding: space.lg,
            textAlignVertical: "top",
          }}
          value={values.description ?? ""}
        />
      </Section>

      <Section>
        <InlineRow label={t("scheduleStartsAtLabel")}>
          <DateTimeField
            dateAccessibilityLabel={t("scheduleStartsAtLabel")}
            timeAccessibilityLabel={t("scheduleStartsAtLabel")}
            value={new Date(values.startsAt)}
            onChange={changeStart}
          />
        </InlineRow>
        <Separator inset={space.lg} />
        <InlineRow label={t("scheduleEndsAtLabel")}>
          <DateTimeField
            dateAccessibilityLabel={t("scheduleEndsAtLabel")}
            timeAccessibilityLabel={t("scheduleEndsAtLabel")}
            minimumDate={new Date(values.startsAt)}
            value={new Date(values.endsAt)}
            onChange={(date) =>
              setValues((current) => ({ ...current, endsAt: date.toISOString() }))
            }
          />
        </InlineRow>
        <Separator inset={space.lg} />
        <InlineRow label={t("scheduleTypeLabel")}>
          <MenuView
            actions={ACTIVITY_KINDS.map((kind) => ({
              id: kind,
              title: scheduleTypeLabel(kind, t),
              state: values.type === kind ? ("on" as const) : ("off" as const),
            }))}
            onPressAction={({ nativeEvent }) =>
              setValues((current) => {
                const type = nativeEvent.event as ActivityKind;
                return {
                  ...current,
                  type,
                  requiresScan: isMealActivityKind(type) || current.requiresScan,
                };
              })
            }
          >
            <View
              style={{ alignItems: "center", flexDirection: "row", gap: space.sm, minHeight: 44 }}
            >
              <Text style={{ color: colors.secondaryLabel, fontSize: type.callout.fontSize }}>
                {scheduleTypeLabel(values.type, t)}
              </Text>
              <SymbolView
                accessible={false}
                name="chevron.up.chevron.down"
                tintColor={colors.secondaryLabel}
                size={14}
              />
            </View>
          </MenuView>
        </InlineRow>
      </Section>

      <Section>
        <FieldRow icon="location" label={t("scheduleLocationLabel")}>
          <TextInput
            accessibilityLabel={t("scheduleLocationLabel")}
            onChangeText={(location) =>
              setValues((current) => ({ ...current, location: location || null }))
            }
            placeholder={t("scheduleLocationLabel")}
            placeholderTextColor={colors.tertiaryLabel}
            style={{ color: colors.label, flex: 1, fontSize: type.callout.fontSize, minHeight: 44 }}
            value={values.location ?? ""}
          />
        </FieldRow>
      </Section>

      <Section title={t("scheduleFilterAudience")} footer={t("scheduleStaffSeeAllHint")}>
        {SCHEDULE_AUDIENCES.map((audience, index) => {
          const selected = (values.audiences ?? []).includes(audience);
          return (
            <View key={audience}>
              {index > 0 ? <Separator inset={space.lg} /> : null}
              <ToggleRow
                label={audienceLabel(audience, t)}
                value={selected}
                disabled={isMealActivityKind(values.type) && audience === "participant"}
                onChange={(next) => {
                  const audiences = next
                    ? [...(values.audiences ?? []), audience]
                    : (values.audiences ?? []).filter((a) => a !== audience);
                  setValues((current) => ({
                    ...current,
                    audiences,
                    requiresScan: audiences.includes("participant") ? current.requiresScan : false,
                    // Mirror the API's own normalization immediately so the
                    // form never shows a "Shown"/scheduled-publish state
                    // that's about to become a no-op (H59 follow-up).
                    ...(audiences.length === 0
                      ? { visibility: "hidden" as const, publishAt: null }
                      : {}),
                  }));
                  if (audiences.length === 0) setScheduledPublish(false);
                }}
              />
            </View>
          );
        })}
      </Section>

      {hasAudience ? (
        <Section title={t("schedulePublishingLabel")}>
          <ToggleRow
            label={t("scheduleVisibilityLabel")}
            value={values.visibility === "shown"}
            onChange={(shown) =>
              setValues((current) => ({
                ...current,
                visibility: shown ? "shown" : "hidden",
              }))
            }
          />
          {values.visibility === "shown" ? null : (
            <>
              <Separator inset={space.lg} />
              <ToggleRow
                label={t("schedulePublishAtLabel")}
                value={scheduledPublish}
                onChange={setScheduledPublish}
              />
              {scheduledPublish ? (
                <View style={{ padding: space.lg, paddingTop: 0 }}>
                  <DateTimeField
                    dateAccessibilityLabel={t("schedulePublishAtLabel")}
                    timeAccessibilityLabel={t("schedulePublishAtLabel")}
                    value={values.publishAt ? new Date(values.publishAt) : new Date()}
                    onChange={(date) =>
                      setValues((current) => ({ ...current, publishAt: date.toISOString() }))
                    }
                  />
                </View>
              ) : null}
            </>
          )}
          {(values.audiences ?? []).includes("participant") ? (
            <>
              <Separator inset={space.lg} />
              <ToggleRow
                label={t("scheduleRequiresScanLabel")}
                value={values.requiresScan}
                onChange={(requiresScan) => setValues((current) => ({ ...current, requiresScan }))}
              />
            </>
          ) : null}
          <Separator inset={space.lg} />
          <ToggleRow
            label={t("scheduleLiveActivityLabel")}
            value={values.liveActivityAudience === true}
            onChange={(liveActivityAudience) =>
              setValues((current) => ({ ...current, liveActivityAudience }))
            }
          />
        </Section>
      ) : null}

      <PressableFeedback
        feedback="opacity"
        accessibilityRole="button"
        accessibilityState={{ expanded: moreOpen }}
        onPress={() => setMoreOpen((open) => !open)}
        style={{
          alignItems: "center",
          alignSelf: "flex-start",
          flexDirection: "row",
          gap: space.sm,
          minHeight: 44,
          paddingHorizontal: space.lg,
        }}
      >
        <SymbolView
          accessible={false}
          name="chevron.right"
          size={13}
          tintColor={colors.accent}
          weight="semibold"
          style={{ transform: [{ rotate: moreOpen ? "90deg" : "0deg" }] }}
        />
        <Text style={{ color: colors.accent, fontSize: type.callout.fontSize }}>
          {t("scheduleMoreOptions")}
        </Text>
      </PressableFeedback>

      {moreOpen ? (
        // A guide line down the left edge: what is inside "More options" is nested, not another card.
        <View
          style={{
            borderLeftColor: colors.separator,
            borderLeftWidth: 2,
            gap: 22,
            marginLeft: space.lg,
            paddingLeft: space.lg,
          }}
        >
          <FormModalTranslationsDisclosure
            alwaysOpen
            expanded={translationsOpen}
            onToggle={() => setTranslationsOpen((open) => !open)}
            onTranslate={() => void autoTranslate()}
            translateAccessibilityState={{
              busy: translating,
              disabled: blankTargetLanguages.length === 0,
            }}
            translateAvailable={translateAvailable}
            translateButtonStyle={{ paddingHorizontal: 16, paddingVertical: 10 }}
            translateDisabled={translating || blankTargetLanguages.length === 0}
            translating={translating}
          >
            {targetLanguages.map((language) => (
              <View key={language} style={{ gap: 8 }}>
                <Section flat title={`${t("scheduleTitleLabel")} · ${languageTag(language, t)}`}>
                  <TextInput
                    accessibilityLabel={t("scheduleTitleLabel")}
                    onChangeText={(title) =>
                      setTranslations((current) => ({
                        ...current,
                        [language]: { ...current[language], title },
                      }))
                    }
                    placeholderTextColor={colors.tertiaryLabel}
                    style={{
                      color: colors.label,
                      fontSize: type.callout.fontSize,
                      paddingVertical: space.md,
                      borderBottomColor: colors.separator,
                      borderBottomWidth: StyleSheet.hairlineWidth,
                    }}
                    value={translations[language]?.title ?? ""}
                  />
                </Section>
                <Section
                  flat
                  title={`${t("scheduleDescriptionLabel")} · ${languageTag(language, t)}`}
                >
                  <TextInput
                    accessibilityLabel={t("scheduleDescriptionLabel")}
                    multiline
                    onChangeText={(description) =>
                      setTranslations((current) => ({
                        ...current,
                        [language]: { ...current[language], description },
                      }))
                    }
                    placeholderTextColor={colors.tertiaryLabel}
                    style={{
                      color: colors.label,
                      fontSize: type.callout.fontSize,
                      lineHeight: 22,
                      minHeight: 70,
                      paddingVertical: space.md,
                      borderBottomColor: colors.separator,
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      textAlignVertical: "top",
                    }}
                    value={translations[language]?.description ?? ""}
                  />
                </Section>
              </View>
            ))}
          </FormModalTranslationsDisclosure>

          <SpeakersField flat speakers={speakers} onChange={setSpeakers} />

          <CompaniesField flat enterpriseIds={enterpriseIds} onChange={setEnterpriseIds} />

          <OwnersField flat owners={owners} onChange={setOwners} scheduleId={scheduleId} />

          <Section flat title={t("scheduleStaffInformation")}>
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
                placeholderTextColor={colors.tertiaryLabel}
                style={{
                  color: colors.label,
                  flex: 1,
                  fontSize: type.callout.fontSize,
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
                placeholderTextColor={colors.tertiaryLabel}
                style={{
                  color: colors.label,
                  flex: 1,
                  fontSize: type.callout.fontSize,
                  lineHeight: 22,
                  minHeight: 80,
                  paddingTop: space.md,
                  textAlignVertical: "top",
                }}
                value={values.notes ?? ""}
              />
            </FieldRow>
          </Section>
        </View>
      ) : null}
    </FormModalShell>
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
  flat,
}: {
  owners: ScheduleOwner[];
  onChange: (owners: ScheduleOwner[]) => void;
  scheduleId?: number;
  flat?: boolean;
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
      flat={flat}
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
