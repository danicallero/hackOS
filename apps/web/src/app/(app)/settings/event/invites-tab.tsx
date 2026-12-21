"use client";

// Invited-account requirements category (INVITES_MANAGE, H10): whether an
// invited sponsor/staff account must supply a shirt size, and whether their
// claim form shows dietary-restriction fields at all. Off by default — not
// every event caters on-site sponsors/staff. The shirt-size catalog itself
// lives in Settings → Libraries, next to the other shared reference lists
// (food intolerances, universities) that feed application forms and
// profiles — this tab only owns the two invite-claim requirement toggles.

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

/**
 * Each requirement is a single setting, so it applies at once
 * (docs/ui-standard.md §4): shown optimistically, rolled back with a toast if
 * the save fails.
 */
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
    <div className="space-y-(--page-section-gap)">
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
