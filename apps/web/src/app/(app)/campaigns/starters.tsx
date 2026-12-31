"use client";

import type { CampaignStarter } from "@hackos/shared/campaigns";
import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { PageSection, RowList } from "@/components/common/page-section";
import { Button } from "@/components/ui/button";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { CreateCampaignPanel } from "./create-campaign-panel";
import { STARTER_NAME, type useStarters } from "./use-starters";

export function Starters({ left, error, reload }: ReturnType<typeof useStarters>) {
  const { t } = useLocale();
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
        {left.map((starter) => (
          <StarterRow key={starter} starter={starter} />
        ))}
      </RowList>
    </PageSection>
  );
}

function StarterRow({ starter }: { starter: CampaignStarter }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  return (
    <div className="flex items-center justify-between gap-4 px-2 py-3">
      <span className="font-medium">{t(STARTER_NAME[starter])}</span>
      <Button variant="outline" onClick={() => setOpen(true)}>
        {t("campaignUseTemplate")}
      </Button>
      <CreateCampaignPanel starter={starter} open={open} onOpenChange={setOpen} />
    </div>
  );
}
