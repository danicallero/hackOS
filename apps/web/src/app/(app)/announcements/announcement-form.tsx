"use client";

import {
  announcementDestinationProblem,
  announcementDestinationText,
  emptyAnnouncementForm,
  type TargetingMode,
  targetingModeOf,
} from "@hackos/shared/announcement-form";
import { BellRingingIcon } from "@phosphor-icons/react/dist/csr/BellRinging";
import { CalendarBlankIcon } from "@phosphor-icons/react/dist/csr/CalendarBlank";
import { ForkKnifeIcon } from "@phosphor-icons/react/dist/csr/ForkKnife";
import { MegaphoneIcon } from "@phosphor-icons/react/dist/csr/Megaphone";
import { MonitorIcon } from "@phosphor-icons/react/dist/csr/Monitor";
import { PaperPlaneTiltIcon } from "@phosphor-icons/react/dist/csr/PaperPlaneTilt";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useEffect, useState } from "react";
import { DateTimeInput } from "@/components/common/datetime-input";
import { BARE_FIELD, FieldError, Row, RowGroup, SwitchRow } from "@/components/common/form-rows";
import { MultiSelect } from "@/components/common/multi-select";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SubmitButton } from "@/components/common/submit-button";
import { type UserOption, UserPicker } from "@/components/common/user-picker";
import { WritingLanguageMenu } from "@/components/common/writing-language-menu";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { apiErrorText } from "@/lib/api-error-text";
import { fromDatetimeLocal, getTimeZoneLabel } from "@/lib/datetime";
import { pickText, type Translate, useLocale } from "@/lib/i18n";
import type { AnnouncementInput, NotificationChannel } from "@/lib/notifications";
import { notificationsApi } from "@/lib/notifications";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

const CHANNELS: NotificationChannel[] = ["in_app", "email", "push"];
const LANGUAGES = ["es", "gl", "en"] as const;
type ContentLanguage = (typeof LANGUAGES)[number];

function channelLabel(channel: NotificationChannel, t: Translate): string {
  const map: Record<NotificationChannel, string> = {
    in_app: t("channelInApp"),
    email: t("email"),
    push: t("channelPush"),
  };
  return map[channel];
}

export const EMPTY_ANNOUNCEMENT_FORM: AnnouncementInput = emptyAnnouncementForm();

/**
 * Form modal for creating or editing announcements.
 * Laid out like the programme creator (H48, H50). Handles trilingual content, scheduling, channel delivery, and recipient targeting.
 * Must be used with a `key` prop that changes when the entity changes (create vs. edit with different IDs) to reset form state on remount.
 */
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
  /** Display info for `initial.recipientUserIds`, when editing (edit-mode hydration). */
  initialRecipients?: UserOption[];
  submitLabel: string;
  onSubmit: (values: AnnouncementInput) => Promise<void>;
}) {
  const { t, language } = useLocale();
  const [values, setValues] = useState(initial);
  const [recipients, setRecipients] = useState<UserOption[]>(initialRecipients ?? []);
  const [roles, setRoles] = useState<Array<{ id: number; name: string }>>([]);
  const { intolerances } = useFoodIntolerances();
  // Tracked as its own state rather than derived from role/intolerance filters:
  // picking "By role" or "Specific people" starts with an empty
  // selection, and a purely-derived mode would immediately snap back to
  // "everyone" the moment those arrays are empty, making the mode
  // unselectable in the first place.
  const [targetingMode, setTargetingModeState] = useState<TargetingMode>(targetingModeOf(initial));
  const [pending, setPending] = useState(false);
  const [contentError, setContentError] = useState<string | null>(null);
  // Hidden by default: only shown once the availability check confirms a
  // provider is configured, so the form works identically (manual entry
  // only) on a deployment with no translation provider at all.
  const [translateAvailable, setTranslateAvailable] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [writingLanguage, setWritingLanguage] = useState<ContentLanguage>(() => {
    const filled = LANGUAGES.filter((code) =>
      code === "es" ? initial.title : initial.translations[code].title,
    );
    return filled.length === 0 || filled.includes(language) ? language : (filled[0] ?? language);
  });

  // Check translation provider availability on mount (only once per session, not per entity)
  useEffect(() => {
    let cancelled = false;
    notificationsApi
      .translateAvailability()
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

  const content: Record<ContentLanguage, { title: string; body: string }> = {
    es: { title: values.title, body: values.body },
    gl: values.translations.gl,
    en: values.translations.en,
  };
  const isComplete = (code: ContentLanguage) =>
    Boolean(content[code].title.trim() && content[code].body.trim());
  const translationSource = LANGUAGES.find(isComplete);
  const translationTargets = LANGUAGES.filter((code) => !isComplete(code));
  const filledLanguages = new Set<ContentLanguage>(
    LANGUAGES.filter((code) => content[code].title.trim() || content[code].body.trim()),
  );

  function write(field: "title" | "body", value: string) {
    setValues((v) => ({
      ...v,
      ...(writingLanguage === "es" ? { [field]: value } : {}),
      translations: {
        ...v.translations,
        [writingLanguage]: { ...v.translations[writingLanguage], [field]: value },
      },
    }));
  }

  // Fills only the languages still empty, never a text someone typed.
  async function autoTranslate() {
    if (!translationSource || translationTargets.length === 0) return;
    setTranslating(true);
    try {
      const { translations } = await notificationsApi.translateAnnouncement({
        title: content[translationSource].title,
        body: content[translationSource].body,
        sourceLanguage: translationSource,
        targetLanguages: translationTargets,
      });
      setValues((v) => ({
        ...v,
        title: translations.es?.title ?? v.title,
        body: translations.es?.body ?? v.body,
        translations: { ...v.translations, ...translations },
      }));
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotTranslate")), t("toastTranslate"));
    } finally {
      setTranslating(false);
    }
  }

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

  async function submit() {
    if (destinationProblem) return;
    const publishAt = values.publishAt ? fromDatetimeLocal(values.publishAt) : null;
    const expiresAt = values.expiresAt ? fromDatetimeLocal(values.expiresAt) : null;
    if ((values.publishAt && !publishAt) || (values.expiresAt && !expiresAt)) {
      toast.error(t("enterValidDatesTimes"), t("toastAnnouncementDates"));
      return;
    }
    if (invalidWindow) {
      document.getElementById("announcement-expires-at")?.focus();
      return;
    }
    const completeLanguages = LANGUAGES.filter((code) => {
      const translation = values.translations[code];
      return Boolean(translation.title.trim() && translation.body.trim());
    });
    const incompleteLanguage = LANGUAGES.find((code) => {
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
      return;
    }
    const translations = Object.fromEntries(
      completeLanguages.map((language) => [language, values.translations[language]]),
    ) as AnnouncementInput["translations"];
    const primaryLanguage = completeLanguages[0];
    const primary = values.translations[primaryLanguage];
    setContentError(null);
    setPending(true);
    try {
      await onSubmit({
        ...values,
        title: primary.title.trim(),
        body: primary.body.trim(),
        translations,
        publishAt,
        expiresAt: values.screenPlacement === "none" ? null : expiresAt,
      });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotSaveAnnouncement")), t("publishAnnouncement"));
    } finally {
      setPending(false);
    }
  }

  return (
    <SidePanelEditor
      size="wide"
      openHeader
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      icon={MegaphoneIcon}
      footer={
        <>
          <p
            aria-live="polite"
            className={cn("w-full text-sm text-pretty", destinationProblem && "text-destructive")}
          >
            {destinationText}
          </p>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            {t("cancel")}
          </Button>
          <SubmitButton
            pending={pending}
            onClick={submit}
            disabled={filledLanguages.size === 0 || Boolean(destinationProblem)}
          >
            {submitLabel}
          </SubmitButton>
        </>
      }
    >
      <div className="space-y-5">
        <RowGroup>
          <div className="pr-2 pl-4">
            <div className="flex items-center gap-2">
              <Textarea
                id="announcement-title"
                rows={1}
                lang={writingLanguage}
                aria-label={t("titleLabel")}
                aria-invalid={Boolean(contentError)}
                aria-describedby={contentError ? "announcement-content-error" : undefined}
                value={content[writingLanguage].title}
                onChange={(e) => write("title", e.target.value.replace(/\n/g, " "))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.preventDefault();
                }}
                placeholder={t("titleLabel")}
                className={cn(
                  BARE_FIELD,
                  "min-h-0 min-w-0 flex-1 resize-none py-4 text-2xl font-bold md:text-2xl",
                )}
              />
              <WritingLanguageMenu
                writing={writingLanguage}
                onWriting={(code) => setWritingLanguage(code as ContentLanguage)}
                filled={filledLanguages}
                canTranslate={
                  translateAvailable && Boolean(translationSource) && translationTargets.length > 0
                }
                translating={translating}
                onTranslate={() => void autoTranslate()}
              />
            </div>
          </div>
          <div className="border-t px-4">
            <Textarea
              id="announcement-body"
              rows={4}
              lang={writingLanguage}
              aria-label={t("messageLabel")}
              aria-invalid={Boolean(contentError)}
              aria-describedby={contentError ? "announcement-content-error" : undefined}
              value={content[writingLanguage].body}
              onChange={(e) => write("body", e.target.value)}
              placeholder={t("messageLabel")}
              className={cn(BARE_FIELD, "py-3")}
            />
            {contentError && (
              <FieldError id="announcement-content-error">{contentError}</FieldError>
            )}
          </div>
        </RowGroup>

        <RowGroup title={t("announcementDeliverySection")}>
          <SwitchRow
            id="announcement-notify-users"
            icon={BellRingingIcon}
            label={t("announcementNotifyUsers")}
            checked={values.notifyUsers}
            onCheckedChange={(notifyUsers) => setValues((v) => ({ ...v, notifyUsers }))}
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
                <Label htmlFor="announcement-targeting" className="font-normal">
                  {t("announcementTargetingLabel")}
                </Label>
                <Select
                  value={targetingMode}
                  onValueChange={(mode) => setTargetingMode(mode as TargetingMode)}
                >
                  <SelectTrigger id="announcement-targeting" className={BARE_FIELD}>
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
                      inDialog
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
                      inDialog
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
                      inDialog
                    />
                    {recipients.length === 0 ? (
                      <p className="text-muted-foreground text-sm">
                        {t("announcementNoRecipientsYet")}
                      </p>
                    ) : (
                      <ul className="divide-border divide-y">
                        {recipients.map((user) => (
                          <li
                            key={user.id}
                            className="flex items-center justify-between gap-2 py-1"
                          >
                            <span className="text-sm">
                              {[user.name, user.surname].filter(Boolean).join(" ").trim() ||
                                user.email}
                            </span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={t("remove")}
                              onClick={() => removeRecipient(user.id)}
                            >
                              <XIcon aria-hidden="true" className="size-4" />
                            </Button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </Row>
              )}
            </>
          )}
          <Row icon={MonitorIcon} className="justify-between">
            <Label htmlFor="announcement-screen-placement" className="font-normal">
              {t("announcementScreenPlacement")}
            </Label>
            <Select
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
              <SelectTrigger id="announcement-screen-placement" className={BARE_FIELD}>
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
          <p className="text-muted-foreground px-4 text-xs text-pretty">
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
        <p className="text-muted-foreground px-4 text-xs text-pretty">
          {t("publishDestinationsHint", { timezone: getTimeZoneLabel() })}
        </p>
        {invalidWindow && <FieldError>{t("endTimeAfterStart")}</FieldError>}
      </div>
    </SidePanelEditor>
  );
}
