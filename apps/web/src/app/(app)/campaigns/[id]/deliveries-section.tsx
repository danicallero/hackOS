"use client";

import { CAMPAIGN_NAME_MAX_LENGTH, type Campaign } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { flushSync } from "react-dom";
import { InlineTextForm, inlineEditorTriggerId } from "@/components/common/inline-text-form";
import { PageSection } from "@/components/common/page-section";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useMounted } from "@/hooks/use-mounted";
import { apiErrorText } from "@/lib/api-error-text";
import { deliveriesApi, storeDelivery } from "@/lib/campaign-deliveries";
import { campaignName } from "@/lib/campaigns";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { toast } from "@/lib/toast";
import { DeliveryList } from "./delivery-list";

export function DeliveriesSection({ campaign }: { campaign: Campaign }) {
  const { t } = useLocale();
  const router = useRouter();
  const mounted = useMounted();
  const nameId = useId();
  const canChange = useCan(CAPABILITIES.CAMPAIGNS_WRITE) && campaign.status === "active";
  const [naming, setNaming] = useState(false);

  async function create(name: string | null) {
    try {
      const delivery = await deliveriesApi.createEmail(campaign.id, campaignName(name ?? ""));
      storeDelivery(delivery);
      if (!mounted.current) return true;
      // The name is saved: its editor must be gone, or leaving would ask about unsaved changes.
      flushSync(() => setNaming(false));
      router.push(`/campaigns/${campaign.id}/deliveries/${delivery.id}`);
      return true;
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotCreateCampaignEmail")), t("newCampaignEmail"));
      return false;
    }
  }

  return (
    <PageSection
      prominent
      title={t("campaignDeliveries")}
      action={
        canChange && (
          <Button
            id={inlineEditorTriggerId(nameId)}
            variant="outline"
            aria-expanded={naming}
            onClick={() => setNaming(true)}
          >
            <PlusIcon aria-hidden="true" />
            {t("newCampaignEmail")}
          </Button>
        )
      }
    >
      {naming && canChange && (
        <div className="grid gap-1 px-1 py-2.5">
          <Label htmlFor={nameId}>{t("campaignEmailName")}</Label>
          <InlineTextForm
            id={nameId}
            value={null}
            required
            maxLength={CAMPAIGN_NAME_MAX_LENGTH}
            onSave={create}
            onClose={() => setNaming(false)}
          />
        </div>
      )}
      <DeliveryList campaignId={campaign.id} canChange={canChange} />
    </PageSection>
  );
}
