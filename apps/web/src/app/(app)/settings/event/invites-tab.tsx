"use client";

// Invited-account requirements category (INVITES_MANAGE, H10): whether an
// invited sponsor/staff account must supply a shirt size, and whether their
// claim form shows dietary-restriction fields at all. Off by default — not
// every event caters on-site sponsors/staff. The shirt-size catalog itself
// lives in Settings → Libraries, next to the other shared reference lists
// (food intolerances, universities) that feed application forms and
// profiles — this tab only owns the two invite-claim requirement toggles.

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { FormActions } from "@/components/common/form-actions";
import { RowGroup, SwitchRow } from "@/components/common/form-rows";
import { SectionCard } from "@/components/common/section-card";
import { useCategorySaveState } from "@/hooks/use-category-save-state";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import type { EventConfig } from "@/lib/types";
import { EventConfigLoadState, useEventConfig } from "./event-config-context";
import { SettingsSection } from "./settings-section";

const schema = z.object({
  requireSponsorShirtSize: z.boolean(),
  requireSponsorDietary: z.boolean(),
  requireStaffShirtSize: z.boolean(),
  requireStaffDietary: z.boolean(),
});

type Values = z.infer<typeof schema>;

const GROUPS = [
  {
    titleKey: "invitesSponsorsGroup",
    fields: [
      { name: "requireSponsorShirtSize", labelKey: "requireSponsorShirtSizeLabel" },
      { name: "requireSponsorDietary", labelKey: "requireSponsorDietaryLabel" },
    ],
  },
  {
    titleKey: "invitesStaffGroup",
    fields: [
      { name: "requireStaffShirtSize", labelKey: "requireStaffShirtSizeLabel" },
      { name: "requireStaffDietary", labelKey: "requireStaffDietaryLabel" },
    ],
  },
] as const;

function fromConfig(cfg: EventConfig): Values {
  return {
    requireSponsorShirtSize: cfg.requireSponsorShirtSize,
    requireSponsorDietary: cfg.requireSponsorDietary,
    requireStaffShirtSize: cfg.requireStaffShirtSize,
    requireStaffDietary: cfg.requireStaffDietary,
  };
}

export function InvitesTab({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const { t } = useLocale();
  const { config, status, applyConfig } = useEventConfig();
  const form = useForm<Values>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(schema),
    defaultValues: {
      requireSponsorShirtSize: false,
      requireSponsorDietary: false,
      requireStaffShirtSize: false,
      requireStaffDietary: false,
    },
  });
  const { reset, formState } = form;
  const dirtyFields = formState.dirtyFields;
  // The subscription lets react-hook-form preserve dirty values during reset.
  void dirtyFields;
  const [saveState, setSaveState] = useCategorySaveState(formState.isDirty, onDirtyChange);

  useEffect(() => {
    if (config) reset(fromConfig(config), { keepDirtyValues: true });
  }, [config, reset]);

  async function onSubmit(values: Values) {
    setSaveState("saving");
    try {
      const next = await api.put<EventConfig>("/api/event", values);
      applyConfig(next);
      reset(fromConfig(next));
      setSaveState("saved");
      toast.success(t("saved"), { compactTitle: t("toastInviteSettings") });
    } catch (err) {
      setSaveState("error");
      toast.error(apiErrorText(err, t, t("couldNotSaveEventSettings")), t("toastInviteSettings"));
    }
  }

  if (!config || status === "error") {
    return <EventConfigLoadState />;
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="max-w-4xl">
      <SectionCard
        variant="plain"
        stickyFooter
        bodyClassName="space-y-6 pt-0"
        footer={<FormActions pending={formState.isSubmitting} state={saveState} />}
      >
        {GROUPS.map(({ titleKey, fields }) => (
          <SettingsSection key={titleKey} title={t(titleKey)}>
            <RowGroup>
              {fields.map(({ name, labelKey }) => (
                <Controller
                  key={name}
                  control={form.control}
                  name={name}
                  render={({ field }) => (
                    <SwitchRow
                      id={name}
                      label={t(labelKey)}
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  )}
                />
              ))}
            </RowGroup>
          </SettingsSection>
        ))}
      </SectionCard>
    </form>
  );
}
