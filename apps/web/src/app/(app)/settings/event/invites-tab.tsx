"use client";

// H10

import { useState } from "react";
import { RowGroup, SwitchRow } from "@/components/common/form-rows";
import { AnnotatedSection } from "@/components/common/settings-layout";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import type { EventConfig } from "@/lib/types";
import { EventConfigLoadState, useEventConfig } from "./event-config-context";

type Field =
  | "requireSponsorShirtSize"
  | "requireSponsorDietary"
  | "requireStaffShirtSize"
  | "requireStaffDietary";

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

export function InvitesTab() {
  const { t } = useLocale();
  const { config, status, applyConfig } = useEventConfig();
  const [pending, setPending] = useState<Partial<Record<Field, boolean>>>({});

  if (!config || status === "error") {
    return <EventConfigLoadState />;
  }

  async function apply(name: Field, checked: boolean) {
    setPending((current) => ({ ...current, [name]: checked }));
    try {
      applyConfig(await api.put<EventConfig>("/api/event", { [name]: checked }));
      toast.success(t("saved"), { compactTitle: t("toastInviteSettings") });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotSaveEventSettings")), t("toastInviteSettings"));
    } finally {
      setPending(({ [name]: _settled, ...rest }) => rest);
    }
  }

  return (
    <div className="space-y-(--space-within-section)">
      {GROUPS.map(({ titleKey, fields }) => (
        <AnnotatedSection key={titleKey} title={t(titleKey)}>
          <RowGroup>
            {fields.map(({ name, labelKey }) => (
              <SwitchRow
                key={name}
                id={name}
                label={t(labelKey)}
                checked={pending[name] ?? config[name]}
                disabled={pending[name] !== undefined}
                onCheckedChange={(checked) => void apply(name, checked)}
              />
            ))}
          </RowGroup>
        </AnnotatedSection>
      ))}
    </div>
  );
}
