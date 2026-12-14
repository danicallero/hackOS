"use client";

// Onboarding category: which steps the journey has, who it applies to and what
// is required. It has its own endpoint and save scope (#R011); a step that is
// required can never be switched off, and networking consent never required.

import { ATTENDANCE_KINDS, ONBOARDING_STEPS, type OnboardingStep } from "@hackos/shared/onboarding";
import { useEffect, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { FormActions } from "@/components/common/form-actions";
import { Row, RowGroup } from "@/components/common/form-rows";
import { SectionCard } from "@/components/common/section-card";
import { Spinner } from "@/components/common/spinner";
import { WritingLanguageMenu } from "@/components/common/writing-language-menu";
import { STEP_TITLES } from "@/components/onboarding/onboarding-steps";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useCategorySaveState } from "@/hooks/use-category-save-state";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { type MessageKey, useLocale } from "@/lib/i18n";
import {
  readOnboardingSettings,
  type SettingsForm,
  saveOnboardingSettings,
  toConfig,
  toForm,
} from "@/lib/onboarding-settings";
import { toast } from "@/lib/toast";
import type { Language } from "@/lib/types";
import { SettingsSection } from "./settings-section";

const KIND_LABELS: Record<(typeof ATTENDANCE_KINDS)[number], MessageKey> = {
  participant: "onboardingKindParticipant",
  mentor: "onboardingKindMentor",
  sponsor: "onboardingKindSponsor",
  staff: "onboardingKindStaff",
};

const LANGUAGES: Language[] = ["es", "gl", "en"];

export function OnboardingTab({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const { t } = useLocale();
  const settings = useServerResource(["event", "onboarding"], (signal) =>
    readOnboardingSettings(signal),
  );
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [baseline, setBaseline] = useState<string>("");
  const [pending, setPending] = useState(false);
  const [writing, setWriting] = useState<Language>("es");
  const stored = settings.data;

  useEffect(() => {
    if (!stored) return;
    const next = toForm(stored.config);
    setForm((current) => current ?? next);
    setBaseline((current) => current || JSON.stringify(next));
  }, [stored]);

  const dirty = form !== null && JSON.stringify(form) !== baseline;
  const [saveState, setSaveState] = useCategorySaveState(dirty, onDirtyChange);

  if (settings.error)
    return (
      <ContextualError
        message={apiErrorText(settings.error, t, t("couldNotLoadEventSettings"))}
        onRetry={settings.reload}
      />
    );
  if (!form || !stored) return <Spinner className="size-5" />;

  function patchStep(step: OnboardingStep, patch: Partial<SettingsForm["steps"][OnboardingStep]>) {
    setForm((current) => {
      if (!current) return current;
      const next = { ...current.steps[step], ...patch };
      if (!next.enabled) next.required = false;
      return { ...current, steps: { ...current.steps, [step]: next } };
    });
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!form || !stored) return;
    setPending(true);
    setSaveState("saving");
    try {
      await saveOnboardingSettings(toConfig(form, stored.config));
      const fresh = await readOnboardingSettings();
      settings.mutate(fresh);
      const next = toForm(fresh.config);
      setForm(next);
      setBaseline(JSON.stringify(next));
      setSaveState("saved");
      toast.success(t("saved"), { compactTitle: t("onboardingSettingsTitle") });
    } catch (cause) {
      setSaveState("error");
      toast.error(
        apiErrorText(cause, t, t("couldNotSaveEventSettings")),
        t("onboardingSettingsTitle"),
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={save} className="max-w-4xl">
      <SectionCard
        variant="plain"
        stickyFooter
        bodyClassName="space-y-6 pt-0"
        footer={<FormActions pending={pending} state={saveState} disabled={!dirty} />}
      >
        {ONBOARDING_STEPS.map((step) => {
          const item = form.steps[step];
          const id = `onboarding-${step}`;
          // Mentoring applies by permission, so its kinds say who may turn it down.
          const optOut = step === "mentor_profile";
          const kinds = optOut ? form.mentorOptOutKinds : item.kinds;
          return (
            <SettingsSection key={step} title={t(STEP_TITLES[step])}>
              <RowGroup>
                <Row className="flex-wrap gap-x-6 gap-y-2 py-3">
                  <ToggleField
                    id={`${id}-enabled`}
                    label={t("onboardingSettingEnabled")}
                    checked={item.enabled}
                    onChange={(enabled) => patchStep(step, { enabled })}
                  />
                  <ToggleField
                    id={`${id}-required`}
                    label={t("onboardingSettingRequired")}
                    checked={item.required}
                    disabled={!item.enabled || step === "networking" || optOut}
                    onChange={(required) => patchStep(step, { required })}
                  />
                  <ToggleField
                    id={`${id}-reask`}
                    label={t("onboardingSettingReask")}
                    checked={item.reaskOnChange}
                    disabled={!item.enabled}
                    onChange={(reaskOnChange) => patchStep(step, { reaskOnChange })}
                  />
                </Row>
                <Row>
                  <fieldset
                    disabled={!item.enabled}
                    className="flex flex-wrap gap-x-6 gap-y-2 py-3"
                  >
                    <legend className={optOut ? "float-left mr-6 text-sm" : "sr-only"}>
                      {t(optOut ? "onboardingSettingOptOut" : "onboardingSettingKinds")}
                    </legend>
                    {ATTENDANCE_KINDS.map((kind) => (
                      <div key={kind} className="flex items-center gap-2">
                        <Checkbox
                          id={`${id}-${kind}`}
                          checked={kinds.includes(kind)}
                          onCheckedChange={(checked) => {
                            const next = ATTENDANCE_KINDS.filter((k) =>
                              k === kind ? checked === true : kinds.includes(k),
                            );
                            if (optOut) setForm({ ...form, mentorOptOutKinds: next });
                            else patchStep(step, { kinds: next });
                          }}
                        />
                        <Label htmlFor={`${id}-${kind}`} className="font-normal">
                          {t(KIND_LABELS[kind])}
                        </Label>
                      </div>
                    ))}
                  </fieldset>
                </Row>
                {step === "welcome" && (
                  <Row>
                    <div className="w-full space-y-1 py-2">
                      <div className="flex items-center justify-between gap-3">
                        <Label htmlFor={`${id}-message`} className="font-normal">
                          {t("onboardingWelcomeMessage")}
                        </Label>
                        <WritingLanguageMenu
                          writing={writing}
                          onWriting={setWriting}
                          filled={
                            new Set(LANGUAGES.filter((lang) => form.welcomeMessage[lang].trim()))
                          }
                        />
                      </div>
                      <Textarea
                        id={`${id}-message`}
                        lang={writing}
                        rows={3}
                        maxLength={1000}
                        value={form.welcomeMessage[writing]}
                        onChange={(event) =>
                          setForm({
                            ...form,
                            welcomeMessage: {
                              ...form.welcomeMessage,
                              [writing]: event.target.value,
                            },
                          })
                        }
                      />
                    </div>
                  </Row>
                )}
              </RowGroup>
            </SettingsSection>
          );
        })}
      </SectionCard>
    </form>
  );
}

function ToggleField({
  id,
  label,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
      <Label htmlFor={id} className="font-normal">
        {label}
      </Label>
    </div>
  );
}
