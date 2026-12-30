"use client";

import type { CampaignStarter } from "@hackos/shared/campaigns";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { PageSection, RowList } from "@/components/common/page-section";
import { Button } from "@/components/ui/button";
import { useMounted } from "@/hooks/use-mounted";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { campaignsApi, startersKey, storeCampaign } from "@/lib/campaigns";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

const STARTER_NAME: Record<CampaignStarter, MessageKey> = {
  new_year: "campaignStarter_new_year",
};

/** The ones the edition does not have yet: once added, each is one more of its templates. */
export function useStarters(enabled: boolean) {
  const { data, error, reload } = useServerResource(
    startersKey,
    (signal) => campaignsApi.starters(signal),
    { enabled },
  );
  const left = data?.items.filter(({ campaignId }) => campaignId === null) ?? [];
  return { left, error, reload };
}

export function Starters({ left, error, reload }: ReturnType<typeof useStarters>) {
  const { t } = useLocale();
  const router = useRouter();
  const mounted = useMounted();
  const [adding, setAdding] = useState<CampaignStarter | null>(null);

  async function add(starter: CampaignStarter) {
    setAdding(starter);
    try {
      const campaign = await campaignsApi.addStarter(starter);
      storeCampaign(campaign);
      if (mounted.current) router.push(`/campaigns/${campaign.id}`);
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotCreateCampaign")), t("campaignStarterAdd"));
      setAdding(null);
    }
  }

  if (error !== null)
    return (
      <ContextualError
        message={apiErrorText(error, t, t("couldNotLoadCampaignTemplates"))}
        error={error}
        onRetry={reload}
      />
    );
  if (left.length === 0) return null;
  return (
    <PageSection title={t("campaignStarters")}>
      <RowList>
        {left.map(({ starter }) => (
          <div key={starter} className="flex items-center justify-between gap-4 px-2 py-3">
            <span className="font-medium">{t(STARTER_NAME[starter])}</span>
            <Button
              variant="outline"
              loading={adding === starter}
              disabled={adding !== null}
              onClick={() => void add(starter)}
            >
              {t("campaignStarterAdd")}
            </Button>
          </div>
        ))}
      </RowList>
    </PageSection>
  );
}
