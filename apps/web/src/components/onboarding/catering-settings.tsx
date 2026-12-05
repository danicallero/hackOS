"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { DateTimeInput } from "@/components/common/datetime-input";
import { RsvpAudienceSelect } from "@/components/common/rsvp-audience-select";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useRsvpSettings } from "@/hooks/use-rsvp-settings";
import { fromDatetimeLocal, toDatetimeLocal } from "@/lib/datetime";
import { LANGS, languageName, useLocale } from "@/lib/i18n";
import {
  draftToBody,
  type RsvpSettings,
  type RsvpSettingsDraft,
  type RsvpSummary,
  settingsDraftError,
  settingsToDraft,
} from "@/lib/rsvp";
import { cn } from "@/lib/utils";

/** What the host needs to fold the RSVP settings into its own Save. */
export interface RsvpSaveController {
  dirty: boolean;
  invalid: boolean;
  /** Persists the draft; rejects when the request fails. */
  save: () => Promise<void>;
}

/**
 * Organizer RSVP editor for one schedule entry (schedule:manage): enable the
 * RSVP, who is asked, name/description/date overrides and live counts. Answers
 * are always optional. Meals can never ask participants.
 *
 * It has no Save of its own: the settings use a separate endpoint from the
 * entry, so the host (the schedule editor) calls `controller.save()` from its
 * own Save and uses `dirty`/`invalid` for its unsaved-changes guard and
 * disabled state.
 */
export function CateringSettingsPanel({
  scheduleId,
  onController,
}: {
  scheduleId: number;
  onController: (controller: RsvpSaveController | null) => void;
}) {
  const { settings, loadError, reload, save } = useRsvpSettings(scheduleId);
  const { t } = useLocale();
  if (loadError && !settings) {
    return <ContextualError message={t("couldNotLoadRsvpSettings")} onRetry={reload} />;
  }
  if (!settings) return null;
  const version = `${settings.activityId}:${JSON.stringify([
    settings.enabled,
    settings.kinds,
    settings.nameI18n,
    settings.descriptionI18n,
    settings.rsvpDate,
    settings.closesAt,
  ])}`;
  return <SettingsForm key={version} settings={settings} save={save} onController={onController} />;
}

function SettingsForm({
  settings,
  save,
  onController,
}: {
  settings: RsvpSettings;
  save: (body: unknown) => Promise<RsvpSettings>;
  onController: (controller: RsvpSaveController | null) => void;
}) {
  const { t } = useLocale();
  const baseId = useId();
  const initial = useMemo(() => settingsToDraft(settings, toDatetimeLocal), [settings]);
  const [draft, setDraft] = useState<RsvpSettingsDraft>(initial);
  const changed = JSON.stringify(draft) !== JSON.stringify(initial);
  const invalid = settingsDraftError(draft);
  const onControllerRef = useRef(onController);
  onControllerRef.current = onController;

  useEffect(() => {
    onControllerRef.current({
      dirty: changed,
      invalid: Boolean(invalid),
      save: async () => {
        await save(draftToBody(draft, fromDatetimeLocal, settings.isMeal));
      },
    });
  }, [changed, draft, invalid, save, settings.isMeal]);

  useEffect(() => () => onControllerRef.current(null), []);

  const patch = (next: Partial<RsvpSettingsDraft>) => setDraft((d) => ({ ...d, ...next }));

  return (
    <div className="min-w-0 space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={`${baseId}-enabled`}>{t("rsvpEnabled")}</Label>
        <Switch
          id={`${baseId}-enabled`}
          checked={draft.enabled}
          onCheckedChange={(enabled) => patch({ enabled })}
        />
      </div>

      {draft.enabled && (
        <>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">{t("rsvpAudience")}</legend>
            <RsvpAudienceSelect
              id={`${baseId}-audience`}
              value={draft.roleIds}
              onChange={(roleIds) => patch({ roleIds })}
              inDialog
            />
            {settings.isMeal && (
              <p className="text-muted-foreground text-xs">{t("rsvpMealsNoParticipants")}</p>
            )}
          </fieldset>

          <Collapsible>
            <CollapsibleTrigger asChild>
              <Button type="button" variant="ghost" size="sm" className="-ml-2">
                {t("rsvpCustomize")}
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-5 pt-3">
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor={`${baseId}-date`}>{t("rsvpDate")}</Label>
                  <DateTimeInput
                    id={`${baseId}-date`}
                    value={draft.rsvpDate}
                    onChange={(rsvpDate) => patch({ rsvpDate })}
                    nullOption={{ label: t("rsvpUseScheduleDate") }}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`${baseId}-closes`}>{t("rsvpClosesAt")}</Label>
                  <DateTimeInput
                    id={`${baseId}-closes`}
                    value={draft.closesAt}
                    onChange={(closesAt) => patch({ closesAt })}
                    nullOption={{ label: t("rsvpUseDefaultClose") }}
                  />
                </div>
              </div>

              <LocalizedFields
                baseId={baseId}
                label={t("rsvpName")}
                values={draft.nameI18n}
                placeholder={settings.defaults.name}
                onChange={(nameI18n) => patch({ nameI18n })}
              />
              <LocalizedFields
                baseId={`${baseId}-d`}
                label={t("rsvpDescription")}
                values={draft.descriptionI18n}
                placeholder={settings.defaults.description ?? ""}
                multiline
                onChange={(descriptionI18n) => patch({ descriptionI18n })}
              />
            </CollapsibleContent>
          </Collapsible>
        </>
      )}

      {invalid && <p className="text-destructive text-sm">{t(invalid)}</p>}
      {settings.counts && <RsvpCounts counts={settings.counts} />}
    </div>
  );
}

function LocalizedFields({
  baseId,
  label,
  values,
  placeholder,
  multiline = false,
  onChange,
}: {
  baseId: string;
  label: string;
  values: Record<string, string>;
  placeholder: string;
  multiline?: boolean;
  onChange: (values: Record<string, string>) => void;
}) {
  const Field = multiline ? Textarea : Input;
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="grid items-start gap-2 sm:grid-cols-3">
        {LANGS.map((lang) => (
          <Field
            key={lang}
            id={`${baseId}-${lang}`}
            aria-label={`${label} (${languageName(lang)})`}
            placeholder={placeholder}
            value={values[lang] ?? ""}
            onChange={(e) => onChange({ ...values, [lang]: e.target.value })}
          />
        ))}
      </div>
    </fieldset>
  );
}

/** Live headcounts for one activity: answers and who is still missing. */
export function RsvpCounts({ counts }: { counts: RsvpSummary }) {
  const { t } = useLocale();
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
      <Count label={t("rsvpYes")} value={counts.attending} />
      <Count label={t("rsvpNo")} value={counts.notAttending} />
      <Count label={t("rsvpUnsure")} value={counts.unsure} />
      <Count label={t("rsvpUnanswered")} value={counts.unanswered} />
    </dl>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="text-muted-foreground wrap-anywhere">{label}</dt>
      <dd className="font-medium tabular-nums">{value}</dd>
    </div>
  );
}
