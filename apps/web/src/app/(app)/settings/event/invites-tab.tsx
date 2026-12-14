"use client";

// Invited-account requirements category (INVITES_MANAGE, H10): whether an
// invited sponsor/staff account must supply a shirt size, and whether their
// claim form shows dietary-restriction fields at all. Off by default — not
// every event caters on-site sponsors/staff. The shirt-size catalog itself
// lives in Settings → Libraries, next to the other shared reference lists
// (food intolerances, universities) that feed application forms and
// profiles — this tab only owns the two invite-claim requirement toggles.

import { Controller } from "react-hook-form";
import { z } from "zod";
import { RowGroup, SwitchRow } from "@/components/common/form-rows";
import { useLocale } from "@/lib/i18n";
import type { EventConfig } from "@/lib/types";
import { ConfigForm } from "./config-form";
import { EventConfigLoadState } from "./event-config-context";
import { SettingsSection } from "./settings-section";
import { useConfigForm } from "./use-config-form";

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
  const { form, saveState, save, ready } = useConfigForm<Values>({
    schema: schema,
    defaultValues: {
      requireSponsorShirtSize: false,
      requireSponsorDietary: false,
      requireStaffShirtSize: false,
      requireStaffDietary: false,
    },
    fromConfig,
    toastKey: "toastInviteSettings",
    onDirtyChange,
  });
  const { formState } = form;

  async function onSubmit(values: Values) {
    await save(values);
  }

  if (!ready) {
    return <EventConfigLoadState />;
  }

  return (
    <ConfigForm
      onSubmit={form.handleSubmit(onSubmit)}
      pending={formState.isSubmitting}
      state={saveState}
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
    </ConfigForm>
  );
}
