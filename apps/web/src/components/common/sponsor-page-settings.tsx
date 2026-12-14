"use client";

import { useId, useState } from "react";
import { PageInstructions } from "@/components/common/page-instructions";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type I18nText, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

export type SponsorPage = { body: I18nText; shared: boolean };

/** H71: a planning page's instructions and, for sponsor managers, its sharing switch. */
export function SponsorPageSettings({
  page,
  settings,
  canManage,
  onChange,
}: {
  page: "challenges" | "merch";
  settings: SponsorPage;
  canManage: boolean;
  onChange: (settings: SponsorPage) => void;
}) {
  const { t } = useLocale();
  const switchId = useId();
  const [pending, setPending] = useState(false);
  const path = `/api/sponsor-pages/${page}`;
  async function share(shared: boolean) {
    setPending(true);
    try {
      onChange(await api.put<SponsorPage>(path, { shared }));
    } catch (error) {
      toast.error(apiErrorText(error, t, t("sponsorPageSaveError")), t("visibleToOtherCompanies"));
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="space-y-2">
      {canManage && (
        <div className="flex items-center gap-3">
          <Switch
            id={switchId}
            checked={settings.shared}
            disabled={pending}
            onCheckedChange={share}
          />
          <Label htmlFor={switchId}>{t("visibleToOtherCompanies")}</Label>
        </div>
      )}
      <PageInstructions
        title={t("sponsorPageInstructions")}
        saveError={t("sponsorPageSaveError")}
        body={settings.body}
        canEdit={canManage}
        onSave={async (body) => onChange(await api.put<SponsorPage>(path, { body }))}
      />
    </div>
  );
}
