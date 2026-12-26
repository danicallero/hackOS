"use client";

import {
  announcementDestinationProblem,
  announcementDestinationText,
  emptyAnnouncementForm,
  type TargetingMode,
  targetingModeOf,
} from "@hackos/shared/announcement-form";
import { lacksTranslation } from "@hackos/shared/translation";
import { CalendarBlankIcon } from "@phosphor-icons/react/dist/csr/CalendarBlank";
import { ForkKnifeIcon } from "@phosphor-icons/react/dist/csr/ForkKnife";
import { MegaphoneIcon } from "@phosphor-icons/react/dist/csr/Megaphone";
import { MonitorIcon } from "@phosphor-icons/react/dist/csr/Monitor";
import { PaperPlaneTiltIcon } from "@phosphor-icons/react/dist/csr/PaperPlaneTilt";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useEffect, useRef, useState } from "react";
import { DateTimeInput } from "@/components/common/datetime-input";
import { EmptyLine } from "@/components/common/empty-state";
import { BARE_FIELD, ChoiceRow, Row, RowGroup } from "@/components/common/form-rows";
import { MultiSelect } from "@/components/common/multi-select";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SubmitButton } from "@/components/common/submit-button";
import { TranslationReview, useFormTranslation } from "@/components/common/translation-review";
import { type UserOption, UserPicker } from "@/components/common/user-picker";
import { WritingLanguageMenu } from "@/components/common/writing-language-menu";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldError } from "@/components/ui/field-error";
import { IconButton } from "@/components/ui/icon-button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { getFoodIntolerances, useFoodIntolerances } from "@/hooks/use-food-intolerances";
import { useTextEdits } from "@/hooks/use-text-edits";
import { apiErrorText } from "@/lib/api-error-text";
import { fromDatetimeLocal, getTimeZoneLabel } from "@/lib/datetime";
import { pickText, type Translate, useLocale } from "@/lib/i18n";
import { LANGS } from "@/lib/locale";
import type { AnnouncementInput, NotificationChannel } from "@/lib/notifications";
import { notificationsApi } from "@/lib/notifications";
import { toast } from "@/lib/toast";
import { recordReviewed } from "@/lib/translations";
import type { Language } from "@/lib/types";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { cn } from "@/lib/utils";

const CHANNELS: NotificationChannel[] = ["in_app", "email", "push"];

function channelLabel(channel: NotificationChannel, t: Translate): string {
  const map: Record<NotificationChannel, string> = {
    in_app: t("channelInApp"),
    email: t("email"),
    push: t("channelPush"),
  };
  return map[channel];
}

export const EMPTY_ANNOUNCEMENT_FORM: AnnouncementInput = emptyAnnouncementForm();

function withText(
  values: AnnouncementInput,
  code: Language,
  field: "title" | "body",
  value: string,
): AnnouncementInput {
  return {
    ...values,
    ...(code === "es" ? { [field]: value } : {}),
    translations: {
      ...values.translations,
      [code]: { ...values.translations[code], [field]: value },
    },
  };
}

/** H48, H50. Needs a `key` that changes with the edited entity so form state resets. */
export function AnnouncementFormModal({
  open,
  onOpenChange,
  title,
  initial,
  initialRecipients,
  submitLabel,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  initial: AnnouncementInput;
  initialRecipients?: UserOption[];
  submitLabel: string;
  onSubmit: (values: AnnouncementInput) => Promise<void>;
}) {
  const { t, language } = useLocale();
  const [values, setValues] = useState(initial);
  const [recipients, setRecipients] = useState<UserOption[]>(initialRecipients ?? []);
  const [roles, setRoles] = useState<Array<{ id: number; name: string }>>([]);
  const { intolerances } = useFoodIntolerances();
  // State of its own: a mode derived from the filters would snap back to "everyone"
  // while the new selection is still empty.
  const [targetingMode, setTargetingModeState] = useState<TargetingMode>(targetingModeOf(initial));
  const [pending, setPending] = useState(false);
  const [contentError, setContentError] = useState<string | null>(null);
  const [writingLanguage, setWritingLanguage] = useState<Language>(() => {
    const filled = LANGS.filter((code) =>
      code === "es" ? initial.title : initial.translations[code].title,
    );
    return filled.length === 0 || filled.includes(language) ? language : (filled[0] ?? language);
  });

  useEffect(() => {
    let cancelled = false;
    Promise.all([notificationsApi.targetingOptions(), getFoodIntolerances()])
      .then(([options]) => {
        if (cancelled) return;
        setRoles(options.roles);
      })
      .catch(() => {
        if (!cancelled)
          toast.error(t("couldNotLoadAnnouncementTargeting"), t("announcementTargetingLabel"));
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  const content: Record<Language, { title: string; body: string }> = {
    es: { title: values.title, body: values.body },
    gl: values.translations.gl,
    en: values.translations.en,
  };
  const filledLanguages = new Set<Language>(
    LANGS.filter((code) => content[code].title.trim() || content[code].body.trim()),
  );

  const writeIn = (code: Language, field: "title" | "body", value: string) =>
    setValues((v) => withText(v, code, field, value));
  const edits = useTextEdits();
  const write = (field: "title" | "body", value: string) => {
    edits.mark(field, writingLanguage, content[writingLanguage][field], value);
    writeIn(writingLanguage, field, value);
  };

  const contentTexts = (["title", "body"] as const).map((field) => ({
    key: field,
    label: t(field === "title" ? "titleLabel" : "messageLabel"),
    values: { es: content.es[field], gl: content.gl[field], en: content.en[field] },
  }));
  const translation = useFormTranslation(
    () => contentTexts,
    (approved) => {
      for (const item of approved) writeIn(item.target, item.key as "title" | "body", item.text);
    },
    edits,
  );

  const [offering, setOffering] = useState(false);
  const offer = useOverlayPresence(offering && contentTexts);
  /** Approving and sending happen in one step, before the form renders again. */
  const reviewed = useRef(values);

  const invalidWindow =
    Boolean(values.publishAt) &&
    Boolean(values.expiresAt) &&
    new Date(values.expiresAt as string).getTime() <=
      new Date(values.publishAt as string).getTime();

  const canTargetSpecific = values.screenPlacement === "none";
  const destinationProblem = announcementDestinationProblem(values, targetingMode);

  const destinationText = announcementDestinationText(
    values,
    targetingMode,
    {
      roles: roles.filter((role) => values.roleIds.includes(role.id)).map((role) => role.name),
      intolerances: intolerances
        .filter((intolerance) => values.intoleranceIds.includes(intolerance.id))
        .map((intolerance) => pickText(intolerance.label, language)),
    },
    t,
  );

  function setTargetingMode(mode: TargetingMode) {
    setTargetingModeState(mode);
    setValues((v) => ({
      ...v,
      roleIds: mode === "roles" ? v.roleIds : [],
      intoleranceIds: mode === "roles" ? v.intoleranceIds : [],
      recipientUserIds: mode === "specific" ? v.recipientUserIds : [],
    }));
    if (mode !== "specific") setRecipients([]);
  }

  function toggleChannel(channel: NotificationChannel, checked: boolean) {
    setValues((v) => {
      const current = new Set(v.channels);
      if (checked) current.add(channel);
      else current.delete(channel);
      return { ...v, channels: Array.from(current) };
    });
  }

  async function searchRecipients(query: string): Promise<UserOption[]> {
    if (query.trim().length < 2) return [];
    try {
      const result = await notificationsApi.recipientCandidates(query);
      const existing = new Set(values.recipientUserIds);
      return result.users.filter((u) => !existing.has(u.id));
    } catch {
      toast.error(t("searchFailed"), t("toastFindRecipients"));
      return [];
    }
  }

  function addRecipient(user: UserOption) {
    if (values.recipientUserIds.includes(user.id)) return;
    setValues((v) => ({ ...v, recipientUserIds: [...v.recipientUserIds, user.id] }));
    setRecipients((r) => [...r, user]);
  }

  function removeRecipient(userId: number) {
    setValues((v) => ({
      ...v,
      recipientUserIds: v.recipientUserIds.filter((id) => id !== userId),
    }));
    setRecipients((r) => r.filter((u) => u.id !== userId));
  }

  /** H50: publishing sends it, so what it lacks is offered before and not after. */
  function submit() {
    const input = validInput(values);
    if (!input) return;
    const isWritten = contentTexts.some(
      ({ key, values: written }) =>
        written.es !== initial[key] ||
        written.gl !== initial.translations.gl[key] ||
        written.en !== initial.translations.en[key],
    );
    if (translation.available && isWritten && contentTexts.some((text) => lacksTranslation(text))) {
      reviewed.current = values;
      setOffering(true);
    } else void send(input);
  }

  function validInput(values: AnnouncementInput): AnnouncementInput | null {
    const publishAt = values.publishAt ? fromDatetimeLocal(values.publishAt) : null;
    const expiresAt = values.expiresAt ? fromDatetimeLocal(values.expiresAt) : null;
    if ((values.publishAt && !publishAt) || (values.expiresAt && !expiresAt)) {
      toast.error(t("enterValidDatesTimes"), t("toastAnnouncementDates"));
      return null;
    }
    if (invalidWindow) {
      document.getElementById("announcement-expires-at")?.focus();
      return null;
    }
    const completeLanguages = LANGS.filter((code) => {
      const translation = values.translations[code];
      return Boolean(translation.title.trim() && translation.body.trim());
    });
    const incompleteLanguage = LANGS.find((code) => {
      const translation = values.translations[code];
      const hasContent = Boolean(translation.title.trim() || translation.body.trim());
      return hasContent && !(translation.title.trim() && translation.body.trim());
    });
    if (completeLanguages.length === 0 || incompleteLanguage) {
      setContentError(t("announcementTranslationsRequired"));
      const invalid = incompleteLanguage ?? writingLanguage;
      setWritingLanguage(invalid);
      document
        .getElementById(
          values.translations[invalid].title.trim() ? "announcement-body" : "announcement-title",
        )
        ?.focus();
      return null;
    }
    if (destinationProblem) return null;
    const translations = Object.fromEntries(
      completeLanguages.map((language) => [language, values.translations[language]]),
    ) as AnnouncementInput["translations"];
    const primaryLanguage = completeLanguages[0];
    const primary = values.translations[primaryLanguage];
    setContentError(null);
    return {
      ...values,
      title: primary.title.trim(),
      body: primary.body.trim(),
      translations,
      publishAt,
      expiresAt: values.screenPlacement === "none" ? null : expiresAt,
    };
  }

  async function send(input: AnnouncementInput) {
    setPending(true);
    try {
      await onSubmit(input);
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotSaveAnnouncement")), t("publishAnnouncement"));
    } finally {
      setPending(false);
    }
  }

  return (
    <SidePanelEditor
      size="wide"
      open={open}
      pending={pending}
      onOpenChange={onOpenChange}
      title={title}
      icon={MegaphoneIcon}
      footerNote={
        <p aria-live="polite" className={cn(destinationProblem && "text-destructive")}>
          {destinationText}
        </p>
      }
      footer={
        <SubmitButton pending={pending} onClick={submit}>
          {submitLabel}
        </SubmitButton>
      }
    >
      <div className="space-y-(--space-within-section)">
        <RowGroup>
          <div className="pr-2 pl-4">
            <div className="flex items-center gap-2">
              <Textarea
                id="announcement-title"
                rows={1}
                lang={writingLanguage}
                aria-label={t("titleLabel")}
                aria-required
                aria-invalid={Boolean(contentError)}
                aria-describedby={contentError ? "announcement-content-error" : undefined}
                value={content[writingLanguage].title}
                onChange={(e) => write("title", e.target.value.replace(/\n/g, " "))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.preventDefault();
                }}
                placeholder={`${t("titleLabel")} *`}
                className={cn(
                  BARE_FIELD,
                  "min-h-0 min-w-0 flex-1 resize-none py-4 text-2xl font-semibold",
                )}
              />
              <WritingLanguageMenu
                writing={writingLanguage}
                onWriting={(code) => setWritingLanguage(code)}
                filled={filledLanguages}
                modified={contentTexts.some((text) => edits.of(text).length > 0)}
                onTranslate={
                  translation.available && filledLanguages.size > 0 ? translation.open : undefined
                }
              />
            </div>
          </div>
          <div className="border-t px-4 pt-3">
            <Label htmlFor="announcement-body" required>
              {t("messageLabel")}
            </Label>
            <Textarea
              id="announcement-body"
              rows={4}
              lang={writingLanguage}
              aria-required
              aria-invalid={Boolean(contentError)}
              aria-describedby={contentError ? "announcement-content-error" : undefined}
              value={content[writingLanguage].body}
              onChange={(e) => write("body", e.target.value)}
              className={cn(BARE_FIELD, "pt-1 pb-3")}
            />
            {contentError && (
              <FieldError id="announcement-content-error" className="-mt-4.5 mb-0">
                {contentError}
              </FieldError>
            )}
          </div>
        </RowGroup>

        <RowGroup title={t("announcementDeliverySection")}>
          <ChoiceRow
            id="announcement-notify-users"
            type="checkbox"
            label={t("announcementNotifyUsers")}
            checked={values.notifyUsers}
            onChange={(event) => {
              const notifyUsers = event.target.checked;
              setValues((v) => ({ ...v, notifyUsers }));
            }}
          />
          {values.notifyUsers && (
            <>
              <Row icon={PaperPlaneTiltIcon} className="py-2">
                <fieldset className="flex flex-wrap gap-4">
                  <legend className="sr-only">{t("announcementChannelsLabel")}</legend>
                  {CHANNELS.map((channel) => (
                    <div key={channel} className="flex items-center gap-2">
                      <Checkbox
                        id={`announcement-channel-${channel}`}
                        checked={values.channels.includes(channel)}
                        onCheckedChange={(checked) => toggleChannel(channel, checked === true)}
                      />
                      <Label htmlFor={`announcement-channel-${channel}`} className="font-normal">
                        {channelLabel(channel, t)}
                      </Label>
                    </div>
                  ))}
                </fieldset>
              </Row>
              <Row icon={UsersIcon} className="justify-between">
                <Label htmlFor="announcement-targeting" required className="font-normal">
                  {t("announcementTargetingLabel")}
                </Label>
                <Select
                  bare
                  value={targetingMode}
                  onValueChange={(mode) => setTargetingMode(mode as TargetingMode)}
                >
                  <SelectTrigger id="announcement-targeting" aria-required>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="everyone">{t("announcementTargetingEveryone")}</SelectItem>
                    <SelectItem value="roles">{t("announcementTargetingRoles")}</SelectItem>
                    <SelectItem value="specific" disabled={!canTargetSpecific}>
                      {t("announcementTargetingSpecific")}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </Row>
              {targetingMode === "roles" && (
                <>
                  <Row icon={UsersIcon} className="py-2">
                    <MultiSelect
                      id="announcement-role-picker"
                      aria-label={t("announcementRolesLabel")}
                      options={roles.map((role) => ({ value: String(role.id), label: role.name }))}
                      value={values.roleIds.map(String)}
                      onChange={(roleIds) =>
                        setValues((v) => ({ ...v, roleIds: roleIds.map(Number) }))
                      }
                      placeholder={t("announcementRolesPlaceholder")}
                      searchPlaceholder={t("searchRoles")}
                      emptyText={t("noRoles")}
                      maxVisibleBadges={2}
                    />
                  </Row>
                  <Row icon={ForkKnifeIcon} className="py-2">
                    <MultiSelect
                      id="announcement-intolerance-picker"
                      aria-label={t("foodIntolerances")}
                      options={intolerances.map((intolerance) => ({
                        value: String(intolerance.id),
                        label: pickText(intolerance.label, language) || String(intolerance.id),
                      }))}
                      value={values.intoleranceIds.map(String)}
                      onChange={(intoleranceIds) =>
                        setValues((v) => ({ ...v, intoleranceIds: intoleranceIds.map(Number) }))
                      }
                      placeholder={t("selectIntolerances")}
                      searchPlaceholder={t("searchIntolerances")}
                      emptyText={t("noIntolerances")}
                      maxVisibleBadges={2}
                    />
                  </Row>
                </>
              )}
              {targetingMode === "specific" && (
                <Row icon={UsersIcon} className="py-2">
                  <div className="min-w-0 flex-1 space-y-2">
                    <UserPicker
                      id="announcement-recipient-picker"
                      value=""
                      onChange={(_value, user) => {
                        if (user) addRecipient(user);
                      }}
                      search={searchRecipients}
                      minQueryLength={2}
                    />
                    {recipients.length === 0 ? (
                      <EmptyLine className="py-3">{t("announcementNoRecipientsYet")}</EmptyLine>
                    ) : (
                      <ul className="divide-border divide-y">
                        {recipients.map((user) => {
                          const name =
                            [user.name, user.surname].filter(Boolean).join(" ").trim() ||
                            user.email;
                          return (
                            <li
                              key={user.id}
                              className="flex items-center justify-between gap-2 py-1"
                            >
                              <span className="text-sm">{name}</span>
                              <IconButton
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                label={t("removeItemLabel", { name })}
                                onClick={() => removeRecipient(user.id)}
                              >
                                <XIcon aria-hidden="true" />
                              </IconButton>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </Row>
              )}
            </>
          )}
          <Row icon={MonitorIcon} className="justify-between">
            <Label htmlFor="announcement-screen-placement" required className="font-normal">
              {t("announcementScreenPlacement")}
            </Label>
            <Select
              bare
              value={values.screenPlacement}
              onValueChange={(screenPlacement) => {
                // Screen-placed announcements can't target specific recipients (H50).
                if (screenPlacement !== "none" && targetingMode === "specific") {
                  setTargetingModeState("everyone");
                  setRecipients([]);
                }
                setValues((v) => ({
                  ...v,
                  screenPlacement: screenPlacement as AnnouncementInput["screenPlacement"],
                  recipientUserIds: screenPlacement === "none" ? v.recipientUserIds : [],
                }));
              }}
            >
              <SelectTrigger id="announcement-screen-placement" aria-required>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t("announcementPlacementNone")}</SelectItem>
                <SelectItem value="embedded">{t("announcementPlacementEmbedded")}</SelectItem>
                <SelectItem value="fullscreen">{t("announcementPlacementFullscreen")}</SelectItem>
              </SelectContent>
            </Select>
          </Row>
        </RowGroup>
        {values.notifyUsers && !canTargetSpecific && (
          <p className="px-4 type-meta text-pretty">
            {t("announcementScreenTargetingDisabledHint")}
          </p>
        )}

        <RowGroup title={t("announcementPublicationSection")}>
          <Row
            icon={CalendarBlankIcon}
            className="flex-wrap items-start justify-between gap-y-1 py-2"
          >
            <Label
              htmlFor="announcement-publish-at"
              className="flex min-h-9 items-center font-normal"
            >
              {values.screenPlacement === "none" ? t("announcementSendAtLabel") : t("visibleFrom")}
            </Label>
            <div className="w-full sm:w-80">
              <DateTimeInput
                id="announcement-publish-at"
                value={values.publishAt ?? ""}
                onChange={(publishAt) => setValues((v) => ({ ...v, publishAt: publishAt || null }))}
                nullOption={{ label: t("immediatelyLabel") }}
                className="bg-muted border-0 shadow-none"
              />
            </div>
          </Row>
          {values.screenPlacement !== "none" && (
            <Row
              icon={CalendarBlankIcon}
              className="flex-wrap items-start justify-between gap-y-1 py-2"
            >
              <Label
                htmlFor="announcement-expires-at"
                className="flex min-h-9 items-center font-normal"
              >
                {t("visibleUntil")}
              </Label>
              <div className="w-full sm:w-80">
                <DateTimeInput
                  id="announcement-expires-at"
                  value={values.expiresAt ?? ""}
                  onChange={(expiresAt) =>
                    setValues((v) => ({ ...v, expiresAt: expiresAt || null }))
                  }
                  nullOption={{ label: t("noEnd") }}
                  className="bg-muted border-0 shadow-none"
                />
              </div>
            </Row>
          )}
        </RowGroup>
        {translation.panel}
        {offer.value && (
          <TranslationReview
            key={offer.key}
            open={offer.open}
            onOpenChange={setOffering}
            title={t("translationsTitle")}
            texts={offer.value}
            canSuggest
            keepsWritten
            wholeLanguages
            onApprove={async (approved) => {
              await recordReviewed(approved);
              reviewed.current = approved.reduce(
                (current, { target, key, text }) =>
                  withText(current, target, key as "title" | "body", text),
                reviewed.current,
              );
              setValues(reviewed.current);
              edits.clear(approved.map(({ key }) => key));
            }}
            onContinue={() => {
              setOffering(false);
              const input = validInput(reviewed.current);
              if (input) void send(input);
            }}
          />
        )}
        <p className="px-4 type-meta text-pretty">
          {t("publishDestinationsHint", { timezone: getTimeZoneLabel() })}
        </p>
        {invalidWindow && <FieldError>{t("endTimeAfterStart")}</FieldError>}
      </div>
    </SidePanelEditor>
  );
}
