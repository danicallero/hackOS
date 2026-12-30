"use client";

// R011: a required step can never be switched off, and networking consent never required.

import { ATTENDANCE_KINDS, ONBOARDING_STEPS, type OnboardingStep } from "@hackos/shared/onboarding";
import { useEffect, useState } from "react";
import { i18nOverLimit } from "@/components/common/character-count";
import { LoadFailure } from "@/components/common/load-failure";
import { MultilingualInput } from "@/components/common/multilingual-input";
import { useOfferTranslations } from "@/components/common/saved-translation-review";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { STEP_TITLES } from "@/components/onboarding/onboarding-steps";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { useCategorySaveState } from "@/hooks/use-category-save-state";
import { useSaveError } from "@/hooks/use-save-error";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { focusFirstInvalid } from "@/lib/focus-invalid";
import { type MessageKey, useLocale } from "@/lib/i18n";
import {
  MENTOR_KINDS,
  type OnboardingSettingsResponse,
  readOnboardingSettings,
  type SettingsForm,
  saveOnboardingSettings,
  toConfig,
  toForm,
} from "@/lib/onboarding-settings";
import { toast } from "@/lib/toast";
import { applyReviewedTexts } from "@/lib/translations";
import { cn } from "@/lib/utils";
import { ConfigForm } from "./config-form";

const KIND_LABELS: Record<(typeof ATTENDANCE_KINDS)[number], MessageKey> = {
  participant: "onboardingKindParticipant",
  mentor: "onboardingKindMentor",
  sponsor: "onboardingKindSponsor",
  staff: "onboardingKindStaff",
};

const WELCOME_MAX = 1000;

/** Steps down, settings across: one screen instead of a list of the same boxes for each step. */
const STEP_GRID =
  "grid-cols-2 items-center gap-x-4 gap-y-3 @[50rem]/settings:grid @[50rem]/settings:grid-cols-[minmax(0,1fr)_repeat(6,5.5rem)]";

/** The columns name the boxes when there is room for them; the label stays for assistive technology. */
function StepCheck({
  id,
  label,
  checked,
  disabled,
  onCheckedChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  disabled: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <Checkbox
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next) => onCheckedChange(next === true)}
      />
      <Label htmlFor={id} className="font-normal @[50rem]/settings:sr-only">
        {label}
      </Label>
    </div>
  );
}

export function OnboardingTab({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const { t } = useLocale();
  const settings = useServerResource(["event", "onboarding"], (signal) =>
    readOnboardingSettings(signal),
  );
  const offerTranslations = useOfferTranslations();
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [baseline, setBaseline] = useState<string>("");
  const [pending, setPending] = useState(false);
  const stored = settings.data;

  useEffect(() => {
    if (!stored) return;
    const next = toForm(stored.config);
    setForm((current) => current ?? next);
    setBaseline((current) => current || JSON.stringify(next));
  }, [stored]);

  const dirty = form !== null && JSON.stringify(form) !== baseline;
  const [, setSaveState] = useCategorySaveState(dirty, onDirtyChange);
  const { saveError, failSave, clearSaveError } = useSaveError(form);

  if (settings.error)
    return (
      <LoadFailure
        title={t("couldNotLoadEventSettings")}
        error={settings.error}
        onRetry={settings.reload}
      />
    );
  if (!form || !stored)
    return (
      <SkeletonRegion>
        <SkeletonRows rows={5} meta />
      </SkeletonRegion>
    );

  function patchStep(step: OnboardingStep, patch: Partial<SettingsForm["steps"][OnboardingStep]>) {
    setForm((current) => {
      if (!current) return current;
      const next = { ...current.steps[step], ...patch };
      if (!next.enabled) next.required = false;
      return { ...current, steps: { ...current.steps, [step]: next } };
    });
  }

  function show(fresh: OnboardingSettingsResponse) {
    settings.mutate(fresh);
    const next = toForm(fresh.config);
    setForm(next);
    setBaseline(JSON.stringify(next));
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!form || !stored) return;
    if (i18nOverLimit(form.welcomeMessage, WELCOME_MAX)) {
      focusFirstInvalid(event.currentTarget as HTMLElement);
      return;
    }
    setPending(true);
    setSaveState("saving");
    clearSaveError();
    try {
      await saveOnboardingSettings(toConfig(form, stored.config));
      const fresh = await readOnboardingSettings();
      show(fresh);
      setSaveState("saved");
      toast.success(t("saved"), { compactTitle: t("onboardingSettingsTitle") });
      let welcome = { message: fresh.config.welcome?.message ?? {} };
      offerTranslations({
        type: "onboarding",
        id: 1,
        content: welcome,
        onApproved: (approved) => {
          welcome = applyReviewedTexts(welcome, approved);
          const message = { ...fresh.config.welcome, ...welcome };
          show({ ...fresh, config: { ...fresh.config, welcome: message } });
        },
      });
    } catch (cause) {
      setSaveState("error");
      failSave(apiErrorText(cause, t, t("couldNotSaveEventSettings")));
    } finally {
      setPending(false);
    }
  }

  return (
    <ConfigForm
      onSubmit={save}
      pending={pending}
      dirty={dirty}
      error={saveError}
      onDiscard={() => setForm(JSON.parse(baseline) as SettingsForm)}
    >
      <div>
        <div aria-hidden="true" className={cn(STEP_GRID, "hidden border-b pb-2 type-meta")}>
          <span />
          {ATTENDANCE_KINDS.map((kind) => (
            <span key={kind}>{t(KIND_LABELS[kind])}</span>
          ))}
          <span>{t("onboardingSettingRequired")}</span>
          <span>{t("onboardingSettingReask")}</span>
        </div>
        {ONBOARDING_STEPS.map((step) => {
          const item = form.steps[step];
          const id = `onboarding-${step}`;
          const title = t(STEP_TITLES[step]);
          // Mentoring applies by permission, so its kinds say who may turn it down.
          const optOut = step === "mentor_profile";
          const kinds = optOut ? form.mentorOptOutKinds : item.kinds;
          const kindChecks = (optOut ? MENTOR_KINDS : ATTENDANCE_KINDS).map((kind) => (
            <StepCheck
              key={kind}
              id={`${id}-${kind}`}
              label={t(KIND_LABELS[kind])}
              checked={kinds.includes(kind)}
              disabled={!item.enabled}
              onCheckedChange={(checked) => {
                const next = ATTENDANCE_KINDS.filter((k) =>
                  k === kind ? checked : kinds.includes(k),
                );
                if (optOut) setForm({ ...form, mentorOptOutKinds: next });
                else patchStep(step, { kinds: next });
              }}
            />
          ));
          return (
            <fieldset key={step} aria-label={title} className="min-w-0 space-y-3 border-b py-3">
              <div className={cn(STEP_GRID, "grid")}>
                <div className="col-span-full flex items-center gap-2 @[50rem]/settings:col-span-1">
                  <Checkbox
                    id={`${id}-enabled`}
                    checked={item.enabled}
                    onCheckedChange={(enabled) => patchStep(step, { enabled: enabled === true })}
                  />
                  <Label htmlFor={`${id}-enabled`}>{title}</Label>
                </div>
                {optOut ? (
                  <span className="col-span-full text-pretty type-meta @[50rem]/settings:col-span-4">
                    {t("onboardingSettingMentorWho")}
                  </span>
                ) : (
                  kindChecks
                )}
                <StepCheck
                  id={`${id}-required`}
                  label={t("onboardingSettingRequired")}
                  checked={item.required}
                  disabled={!item.enabled || step === "networking" || optOut}
                  onCheckedChange={(required) => patchStep(step, { required })}
                />
                <StepCheck
                  id={`${id}-reask`}
                  label={t("onboardingSettingReask")}
                  checked={item.reaskOnChange}
                  disabled={!item.enabled}
                  onCheckedChange={(reaskOnChange) => patchStep(step, { reaskOnChange })}
                />
              </div>
              {optOut && (
                <fieldset
                  className={cn(STEP_GRID, "grid")}
                  aria-label={t("onboardingSettingOptOut")}
                >
                  <span
                    aria-hidden="true"
                    className="col-span-full type-meta @[50rem]/settings:col-span-2 @[50rem]/settings:pl-6"
                  >
                    {t("onboardingSettingOptOut")}
                  </span>
                  {kindChecks}
                </fieldset>
              )}
              {step === "welcome" && (
                <div className="max-w-132 @[50rem]/settings:pl-6">
                  <MultilingualInput
                    id={`${id}-message`}
                    label={t("onboardingWelcomeMessage")}
                    textarea
                    maxLength={WELCOME_MAX}
                    value={form.welcomeMessage}
                    onChange={(welcomeMessage) => setForm({ ...form, welcomeMessage })}
                  />
                </div>
              )}
            </fieldset>
          );
        })}
      </div>
    </ConfigForm>
  );
}
