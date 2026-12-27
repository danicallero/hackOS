import {
  announcementDestinationProblem,
  announcementDestinationText,
  emptyAnnouncementForm,
  type TargetingMode,
  targetingModeOf,
} from "@hackos/shared/announcement-form";
import { filledLanguages, lacksTranslation } from "@hackos/shared/translation";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { MenuView } from "@/components/app-menu";
import { DateTimeField } from "@/components/date-time-field";
import { EntityPicker, personEntity } from "@/components/entity-picker";
import { FormModalShell, FormModalTranslationsDisclosure } from "@/components/form-modal-sections";
import { InkTextInput, type InkTextInputRef } from "@/components/ink-text-input";
import { Section, Separator, ToggleRow } from "@/components/native-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SymbolView } from "@/components/symbol";
import { TranslationReviewSheet } from "@/components/translation-review-sheet";
import {
  ANNOUNCEMENT_CHANNELS,
  ANNOUNCEMENT_SCREEN_PLACEMENTS,
  type AnnouncementChannel,
  type AnnouncementInput,
  type AnnouncementLanguage,
  type AnnouncementRecipient,
  type AnnouncementScreenPlacement,
  fetchAnnouncementRecipientCandidates,
  fetchAnnouncementTargetingOptions,
  fetchFoodIntolerances,
} from "@/lib/announcements-admin";
import { useLocale } from "@/lib/i18n";
import { toError } from "@/lib/to-error";
import { fetchTranslationAvailability, type ReviewedText, useTextEdits } from "@/lib/translations";
import { useRead } from "@/lib/use-read";
import { colors, type } from "@/theme";

function channelLabel(channel: AnnouncementChannel, t: ReturnType<typeof useLocale>["t"]): string {
  switch (channel) {
    case "in_app":
      return t("notificationsInApp");
    case "email":
      return t("emailLabel");
    case "push":
      return t("notificationsPush");
  }
}

function placementLabel(
  placement: AnnouncementScreenPlacement,
  t: ReturnType<typeof useLocale>["t"],
): string {
  switch (placement) {
    case "none":
      return t("announcementPlacementNone");
    case "embedded":
      return t("announcementPlacementEmbedded");
    case "fullscreen":
      return t("announcementPlacementFullscreen");
  }
}

function targetingLabel(mode: TargetingMode, t: ReturnType<typeof useLocale>["t"]): string {
  switch (mode) {
    case "everyone":
      return t("announcementTargetingEveryone");
    case "roles":
      return t("announcementTargetingRoles");
    case "specific":
      return t("announcementTargetingSpecific");
  }
}

export { announcementToForm } from "@hackos/shared/announcement-form";

/** Spanish is also the announcement's own title and body. */
function withTranslations(current: AnnouncementInput, approved: ReviewedText[]): AnnouncementInput {
  const primary = { title: current.title, body: current.body };
  const translations = { ...current.translations };
  for (const { key, target, text } of approved) {
    const field = key as "title" | "body";
    if (target === "es") primary[field] = text;
    translations[target] = {
      ...(target === "es" ? primary : (translations[target] ?? { title: "", body: "" })),
      [field]: text,
    };
  }
  return { ...current, ...primary, translations };
}

/** H50, DELTA 0601: same field set and validation as the web AnnouncementFormModal. */
export function AnnouncementFormModal({
  visible,
  onClose,
  placeholder,
  initial,
  initialRecipients,
  announcementId,
  onSubmit,
}: {
  visible: boolean;
  onClose: () => void;
  placeholder?: ReactNode;
  initial?: AnnouncementInput;
  initialRecipients?: AnnouncementRecipient[];
  announcementId?: number;
  onSubmit: (values: AnnouncementInput) => Promise<void>;
}) {
  const { t, language } = useLocale();
  const [values, setValues] = useState<AnnouncementInput>(initial ?? emptyAnnouncementForm());
  const [recipients, setRecipients] = useState<AnnouncementRecipient[]>(initialRecipients ?? []);
  const [roles, setRoles] = useState<Array<{ id: number; name: string }>>([]);
  const [intolerances, setIntolerances] = useState<
    Array<{ id: number; label: Record<string, string> }>
  >([]);
  const [targetingMode, setTargetingModeState] = useState<TargetingMode>(
    targetingModeOf(initial ?? emptyAnnouncementForm()),
  );
  const [scheduledSend, setScheduledSend] = useState(Boolean(initial?.publishAt));
  const [scheduledExpiry, setScheduledExpiry] = useState(Boolean(initial?.expiresAt));
  // Lets each language's Title field's "next" key jump straight into its own
  // Message field — a multiline field's own return key inserts a newline
  // instead, so chaining stops there rather than trying to jump languages.
  const bodyRefs = useRef<Record<AnnouncementLanguage, InkTextInputRef | null>>({
    es: null,
    gl: null,
    en: null,
  });
  const [targetingError, setTargetingError] = useState<Error | null>(null);
  const [targetingLoading, setTargetingLoading] = useState(false);
  const [targetingAttempt, setTargetingAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [translateAvailable, setTranslateAvailable] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [offering, setOffering] = useState(false);
  /** Approving and sending happen in one step, before the form renders again. */
  const reviewed = useRef(values);
  reviewed.current = values;
  const [translationsOpen, setTranslationsOpen] = useState(false);

  const canTargetSpecific = values.screenPlacement === "none";
  const destinationProblem = announcementDestinationProblem(values, targetingMode);
  const intoleranceName = (intolerance: (typeof intolerances)[number]) =>
    intolerance.label[language] ??
    intolerance.label.es ??
    intolerance.label.en ??
    String(intolerance.id);
  const destinationText = announcementDestinationText(
    values,
    targetingMode,
    {
      roles: roles.filter((role) => values.roleIds.includes(role.id)).map((role) => role.name),
      intolerances: intolerances
        .filter((intolerance) => values.intoleranceIds.includes(intolerance.id))
        .map(intoleranceName),
    },
    t,
  );

  const [opened, setOpened] = useState<string | null>(null);
  const initialRef = useRef({ initial, initialRecipients });
  initialRef.current = { initial, initialRecipients };
  const ready = visible && !placeholder;
  useEffect(() => {
    if (!ready) return;
    const next = initialRef.current.initial ?? emptyAnnouncementForm();
    setValues(next);
    setRecipients(initialRef.current.initialRecipients ?? []);
    setOpened(JSON.stringify([next, initialRef.current.initialRecipients ?? []]));
    setTargetingModeState(targetingModeOf(next));
    setScheduledSend(Boolean(next.publishAt));
    setScheduledExpiry(Boolean(next.expiresAt));
    setTranslationsOpen(false);
    setReviewing(false);
    setOffering(false);
    setError(null);
  }, [ready]);

  const translateRead = useRead(
    visible ? fetchTranslationAvailability : null,
    setTranslateAvailable,
  );

  useEffect(() => {
    void targetingAttempt;
    if (!visible) return;
    let cancelled = false;
    setTargetingLoading(true);
    void Promise.all([fetchAnnouncementTargetingOptions(), fetchFoodIntolerances()])
      .then(([options, dictionary]) => {
        if (cancelled) return;
        setRoles(options.roles);
        setIntolerances(dictionary);
        setTargetingError(null);
      })
      .catch((cause) => {
        if (!cancelled) setTargetingError(toError(cause));
      })
      .finally(() => {
        if (!cancelled) setTargetingLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [targetingAttempt, visible]);

  const contentOf = (language: AnnouncementLanguage) =>
    language === "es"
      ? { title: values.title, body: values.body }
      : (values.translations[language] ?? { title: "", body: "" });
  const reviewTexts = (["title", "body"] as const).map((field) => ({
    key: field,
    label: t(field === "title" ? "announcementTitleLabel" : "announcementBodyLabel"),
    values: { es: contentOf("es")[field], gl: contentOf("gl")[field], en: contentOf("en")[field] },
  }));

  const edits = useTextEdits();
  const markEdit = (field: "title" | "body", language: AnnouncementLanguage, text: string) =>
    edits.mark(field, language, contentOf(language)[field], text);

  function applyTranslations(approved: ReviewedText[]) {
    edits.approved(approved);
    setTranslationsOpen(true);
    const next = withTranslations(reviewed.current, approved);
    reviewed.current = next;
    setValues(next);
  }

  function setTargetingMode(mode: TargetingMode) {
    setTargetingModeState(mode);
    setValues((current) => ({
      ...current,
      roleIds: mode === "roles" ? current.roleIds : [],
      intoleranceIds: mode === "roles" ? current.intoleranceIds : [],
      recipientUserIds: mode === "specific" ? current.recipientUserIds : [],
    }));
    if (mode !== "specific") setRecipients([]);
  }

  function setScreenPlacement(screenPlacement: AnnouncementScreenPlacement) {
    if (screenPlacement !== "none" && targetingMode === "specific") {
      setTargetingModeState("everyone");
      setRecipients([]);
    }
    if (screenPlacement === "none") setScheduledExpiry(false);
    setValues((current) => ({
      ...current,
      screenPlacement,
      recipientUserIds: screenPlacement === "none" ? current.recipientUserIds : [],
      expiresAt: screenPlacement === "none" ? null : current.expiresAt,
    }));
  }

  /** H50: publishing sends it, so what it lacks is offered before and not after. */
  function save() {
    const input = validInput(values);
    if (!input) return;
    const before = initial ?? emptyAnnouncementForm();
    const isWritten = reviewTexts.some(
      ({ key, values: written }) =>
        written.es !== before[key] ||
        written.gl !== (before.translations.gl?.[key] ?? "") ||
        written.en !== (before.translations.en?.[key] ?? ""),
    );
    if (translateAvailable && isWritten && reviewTexts.some((text) => lacksTranslation(text)))
      setOffering(true);
    else void send(input);
  }

  function validInput(values: AnnouncementInput): AnnouncementInput | null {
    if (destinationProblem) return null;
    const languages = ["es", "gl", "en"] as const;
    const completeLanguages = languages.filter((language) => {
      const translation = values.translations[language];
      return Boolean(translation?.title.trim() && translation.body.trim());
    });
    const incompleteLanguage = languages.find((language) => {
      const translation = values.translations[language];
      const hasContent = Boolean(translation?.title.trim() || translation?.body.trim());
      const isComplete = Boolean(translation?.title.trim() && translation.body.trim());
      return hasContent && !isComplete;
    });
    if (completeLanguages.length === 0 || incompleteLanguage) {
      setError(t("announcementTranslationsRequired"));
      return null;
    }
    const translations = Object.fromEntries(
      completeLanguages.map((language) => [language, values.translations[language]]),
    ) as AnnouncementInput["translations"];
    const primaryLanguage = completeLanguages[0];
    const primary = values.translations[primaryLanguage];
    if (!primary) {
      setError(t("announcementSaveError"));
      return null;
    }
    setError(null);
    return {
      ...values,
      title: primary.title.trim(),
      body: primary.body.trim(),
      translations,
      publishAt: scheduledSend ? values.publishAt : null,
      expiresAt: values.screenPlacement !== "none" && scheduledExpiry ? values.expiresAt : null,
    };
  }

  async function send(input: AnnouncementInput) {
    setPending(true);
    try {
      await onSubmit(input);
    } catch {
      setError(t("announcementSaveError"));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <FormModalShell
        dirty={ready && opened !== null && JSON.stringify([values, recipients]) !== opened}
        visible={visible}
        onClose={onClose}
        onSave={save}
        pending={pending}
        placeholder={placeholder}
        saveDisabled={Boolean(destinationProblem)}
        title={announcementId ? t("announcementEdit") : t("announcementAdd")}
      >
        {translateRead.error ? (
          <RequestFeedback error={translateRead.error} onRetry={translateRead.retry} />
        ) : null}
        {targetingLoading ? <RequestFeedback loading compact /> : null}
        {targetingError ? (
          <RequestFeedback
            error={targetingError}
            message={t("couldNotLoadAnnouncementTargeting")}
            onRetry={() => setTargetingAttempt((current) => current + 1)}
          />
        ) : null}
        <Text
          accessibilityLiveRegion="polite"
          style={{
            color: destinationProblem ? colors.destructiveText : colors.secondaryLabel,
            fontSize: type.footnote.fontSize,
            paddingHorizontal: 16,
          }}
        >
          {destinationText}
        </Text>
        <Section title={`${t("announcementTitleLabel")}, ${t("spanishTag")}`}>
          <InkTextInput
            accessibilityLabel={t("announcementTitleLabel")}
            onChangeText={(title) => {
              markEdit("title", "es", title);
              setValues((current) => ({
                ...current,
                title,
                translations: { ...current.translations, es: { title, body: current.body } },
              }));
            }}
            onSubmitEditing={() => bodyRefs.current.es?.focus()}
            returnKeyType="next"
            style={{ color: colors.label, fontSize: type.callout.fontSize, padding: 16 }}
            value={values.title}
          />
        </Section>

        <Section title={`${t("announcementBodyLabel")}, ${t("spanishTag")}`}>
          <InkTextInput
            ref={(r) => {
              bodyRefs.current.es = r;
            }}
            accessibilityLabel={t("announcementBodyLabel")}
            multiline
            onChangeText={(body) => {
              markEdit("body", "es", body);
              setValues((current) => ({
                ...current,
                body,
                translations: { ...current.translations, es: { title: current.title, body } },
              }));
            }}
            style={{
              color: colors.label,
              fontSize: type.callout.fontSize,
              lineHeight: 22,
              minHeight: 90,
              padding: 16,
              textAlignVertical: "top",
            }}
            value={values.body}
          />
        </Section>

        <FormModalTranslationsDisclosure
          expanded={translationsOpen}
          onToggle={() => setTranslationsOpen((open) => !open)}
          onTranslate={() => setReviewing(true)}
          translateAvailable={translateAvailable}
          translateButtonStyle={{ minHeight: 44, paddingHorizontal: 16 }}
          translateDisabled={!reviewTexts.some((text) => filledLanguages(text.values).length > 0)}
        >
          {(["gl", "en"] as const).map((language) => (
            <View key={language} style={{ gap: 8 }}>
              <Section
                title={`${t("announcementTitleLabel")}, ${t(language === "gl" ? "galicianTag" : "englishTag")}`}
              >
                <InkTextInput
                  accessibilityLabel={t("announcementTitleLabel")}
                  onChangeText={(title) => {
                    markEdit("title", language, title);
                    setValues((current) => ({
                      ...current,
                      translations: {
                        ...current.translations,
                        [language]: {
                          title,
                          body: current.translations[language]?.body ?? "",
                        },
                      },
                    }));
                  }}
                  onSubmitEditing={() => bodyRefs.current[language]?.focus()}
                  returnKeyType="next"
                  style={{
                    color: colors.label,
                    fontSize: type.callout.fontSize,
                    padding: 16,
                  }}
                  value={values.translations[language]?.title ?? ""}
                />
              </Section>
              <Section
                title={`${t("announcementBodyLabel")}, ${t(language === "gl" ? "galicianTag" : "englishTag")}`}
              >
                <InkTextInput
                  ref={(r) => {
                    bodyRefs.current[language] = r;
                  }}
                  accessibilityLabel={t("announcementBodyLabel")}
                  multiline
                  onChangeText={(body) => {
                    markEdit("body", language, body);
                    setValues((current) => ({
                      ...current,
                      translations: {
                        ...current.translations,
                        [language]: {
                          title: current.translations[language]?.title ?? "",
                          body,
                        },
                      },
                    }));
                  }}
                  style={{
                    color: colors.label,
                    fontSize: type.callout.fontSize,
                    lineHeight: 22,
                    minHeight: 70,
                    padding: 16,
                    textAlignVertical: "top",
                  }}
                  value={values.translations[language]?.body ?? ""}
                />
              </Section>
            </View>
          ))}
        </FormModalTranslationsDisclosure>

        <Section title={t("announcementScreenPlacement")}>
          <MenuView
            accessibilityLabel={`${t("announcementScreenPlacement")}, ${placementLabel(values.screenPlacement, t)}`}
            actions={ANNOUNCEMENT_SCREEN_PLACEMENTS.map((placement) => ({
              id: placement,
              title: placementLabel(placement, t),
              state: values.screenPlacement === placement ? ("on" as const) : ("off" as const),
            }))}
            onPressAction={({ nativeEvent }) =>
              setScreenPlacement(nativeEvent.event as AnnouncementScreenPlacement)
            }
          >
            <View
              style={{
                alignItems: "center",
                flexDirection: "row",
                gap: 12,
                minHeight: 50,
                padding: 16,
              }}
            >
              <Text style={{ color: colors.label, flex: 1, fontSize: type.callout.fontSize }}>
                {placementLabel(values.screenPlacement, t)}
              </Text>
              <SymbolView
                name="chevron.up.chevron.down"
                tintColor={colors.secondaryLabel}
                size={14}
              />
            </View>
          </MenuView>
        </Section>

        <Section>
          <ToggleRow
            label={t("announcementNotifyLabel")}
            value={values.notifyUsers}
            onChange={(notifyUsers) => setValues((current) => ({ ...current, notifyUsers }))}
          />
        </Section>
        <Text
          style={{
            color: colors.secondaryLabel,
            fontSize: type.footnote.fontSize,
            paddingHorizontal: 16,
          }}
        >
          {t("announcementNotifyHelp")}
        </Text>

        {values.notifyUsers ? (
          <>
            <Section title={t("announcementChannelsLabel")}>
              {ANNOUNCEMENT_CHANNELS.map((channel, index) => (
                <View key={channel}>
                  {index > 0 ? <Separator /> : null}
                  <ToggleRow
                    label={channelLabel(channel, t)}
                    value={values.channels.includes(channel)}
                    onChange={(checked) =>
                      setValues((current) => ({
                        ...current,
                        channels: checked
                          ? [...current.channels, channel]
                          : current.channels.filter((c) => c !== channel),
                      }))
                    }
                  />
                </View>
              ))}
            </Section>

            <Section title={t("announcementTargetingLabel")}>
              <MenuView
                accessibilityLabel={`${t("announcementTargetingLabel")}, ${targetingLabel(targetingMode, t)}`}
                actions={(["everyone", "roles", "specific"] as TargetingMode[]).map((mode) => ({
                  id: mode,
                  title: targetingLabel(mode, t),
                  attributes:
                    mode === "specific" && !canTargetSpecific ? { disabled: true } : undefined,
                  state: targetingMode === mode ? ("on" as const) : ("off" as const),
                }))}
                onPressAction={({ nativeEvent }) =>
                  setTargetingMode(nativeEvent.event as TargetingMode)
                }
              >
                <View
                  style={{
                    alignItems: "center",
                    flexDirection: "row",
                    gap: 12,
                    minHeight: 50,
                    padding: 16,
                  }}
                >
                  <Text style={{ color: colors.label, flex: 1, fontSize: type.callout.fontSize }}>
                    {targetingLabel(targetingMode, t)}
                  </Text>
                  <SymbolView
                    name="chevron.up.chevron.down"
                    tintColor={colors.secondaryLabel}
                    size={14}
                  />
                </View>
              </MenuView>
              {!canTargetSpecific ? (
                <>
                  <Separator inset={0} />
                  <View style={{ padding: 16 }}>
                    <Text
                      style={{ color: colors.secondaryLabel, fontSize: type.footnote.fontSize }}
                    >
                      {t("announcementScreenTargetingDisabledHint")}
                    </Text>
                  </View>
                </>
              ) : null}
            </Section>

            {targetingMode === "roles" ? (
              <Section>
                <Text
                  style={{
                    color: colors.secondaryLabel,
                    fontSize: type.footnote.fontSize,
                    padding: 16,
                    paddingBottom: 8,
                  }}
                >
                  {t("announcementRolesLabel")}
                </Text>
                {roles.map((role, index) => (
                  <View key={role.id}>
                    {index > 0 ? <Separator /> : null}
                    <ToggleRow
                      label={role.name}
                      value={values.roleIds.includes(role.id)}
                      onChange={(checked) =>
                        setValues((current) => ({
                          ...current,
                          roleIds: checked
                            ? [...current.roleIds, role.id]
                            : current.roleIds.filter((id) => id !== role.id),
                        }))
                      }
                    />
                  </View>
                ))}
                <Text
                  style={{
                    color: colors.secondaryLabel,
                    fontSize: type.footnote.fontSize,
                    padding: 16,
                    paddingBottom: 8,
                  }}
                >
                  {t("foodIntolerances")}
                </Text>
                {intolerances.map((intolerance) => (
                  <View key={intolerance.id}>
                    <Separator />
                    <ToggleRow
                      label={intoleranceName(intolerance)}
                      value={values.intoleranceIds.includes(intolerance.id)}
                      onChange={(checked) =>
                        setValues((current) => ({
                          ...current,
                          intoleranceIds: checked
                            ? [...current.intoleranceIds, intolerance.id]
                            : current.intoleranceIds.filter((id) => id !== intolerance.id),
                        }))
                      }
                    />
                  </View>
                ))}
              </Section>
            ) : null}

            {targetingMode === "specific" ? (
              <RecipientsField
                recipients={recipients}
                onChange={(next) => {
                  setRecipients(next);
                  setValues((current) => ({
                    ...current,
                    recipientUserIds: next.map((recipient) => recipient.id),
                  }));
                }}
              />
            ) : null}
          </>
        ) : null}

        <Section title={t("announcementSendAtLabel")}>
          <ToggleRow
            label={t("announcementScheduleSendLabel")}
            value={scheduledSend}
            onChange={(next) => {
              setScheduledSend(next);
              setValues((current) => ({
                ...current,
                publishAt: next ? (current.publishAt ?? new Date().toISOString()) : null,
              }));
            }}
          />
          {scheduledSend ? (
            <View style={{ padding: 16, paddingTop: 0 }}>
              <DateTimeField
                dateAccessibilityLabel={t("announcementSendAtLabel")}
                timeAccessibilityLabel={t("announcementSendAtLabel")}
                value={values.publishAt ? new Date(values.publishAt) : new Date()}
                onChange={(date) =>
                  setValues((current) => ({ ...current, publishAt: date.toISOString() }))
                }
              />
            </View>
          ) : null}
        </Section>

        {values.screenPlacement !== "none" ? (
          <Section>
            <ToggleRow
              label={t("announcementScheduleVisibleUntilLabel")}
              value={scheduledExpiry}
              onChange={(next) => {
                setScheduledExpiry(next);
                setValues((current) => ({
                  ...current,
                  expiresAt: next
                    ? (current.expiresAt ?? new Date(Date.now() + 60 * 60_000).toISOString())
                    : null,
                }));
              }}
            />
            {scheduledExpiry ? (
              <View style={{ padding: 16, paddingTop: 0 }}>
                <DateTimeField
                  dateAccessibilityLabel={t("announcementScheduleVisibleUntilLabel")}
                  timeAccessibilityLabel={t("announcementScheduleVisibleUntilLabel")}
                  value={values.expiresAt ? new Date(values.expiresAt) : new Date()}
                  onChange={(date) =>
                    setValues((current) => ({ ...current, expiresAt: date.toISOString() }))
                  }
                />
              </View>
            ) : null}
          </Section>
        ) : null}

        {error ? (
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="assertive"
            selectable
            style={{
              color: colors.destructiveText,
              fontSize: type.compact.fontSize,
              textAlign: "center",
            }}
          >
            {error}
          </Text>
        ) : null}
      </FormModalShell>
      {visible && reviewing ? (
        <TranslationReviewSheet
          texts={edits.plan(reviewTexts)}
          drafts={edits.drafts}
          onApply={applyTranslations}
          onClose={() => setReviewing(false)}
        />
      ) : null}
      {visible && offering ? (
        <TranslationReviewSheet
          texts={reviewTexts}
          drafts={edits.drafts}
          keepsWritten
          onApply={applyTranslations}
          onClose={() => setOffering(false)}
          onContinue={() => {
            setOffering(false);
            const input = validInput(reviewed.current);
            if (input) void send(input);
          }}
        />
      ) : null}
    </>
  );
}

/** A recipient must be a real account, so there is no typed-name option. */
function RecipientsField({
  recipients,
  onChange,
}: {
  recipients: AnnouncementRecipient[];
  onChange: (recipients: AnnouncementRecipient[]) => void;
}) {
  const { t } = useLocale();
  const source = useMemo(
    () => ({
      type: "search" as const,
      search: async (query: string) =>
        (await fetchAnnouncementRecipientCandidates(query)).map(personEntity),
    }),
    [],
  );
  return (
    <EntityPicker
      title={t("announcementRecipientsLabel")}
      addLabel={t("pickerAddRecipient")}
      searchPlaceholder={t("announcementRecipientSearchPlaceholder")}
      items={recipients.map(personEntity)}
      source={source}
      onAdd={(entity) => {
        if (entity.userId === undefined || recipients.some((r) => r.id === entity.userId)) return;
        const [name, ...rest] = entity.name.split(" ");
        onChange([
          ...recipients,
          {
            id: entity.userId,
            name: name ?? null,
            surname: rest.join(" ") || null,
            email: entity.detail ?? "",
          },
        ]);
      }}
      onRemove={(entity) => onChange(recipients.filter((r) => r.id !== entity.userId))}
      emptyLabel={t("announcementNoRecipientsYet")}
    />
  );
}
