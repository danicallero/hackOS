"use client";

import {
  CAMPAIGN_DELIVERY_KINDS,
  CAMPAIGN_NAME_MAX_LENGTH,
  type Campaign,
  type CampaignDeliveryKind,
} from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ArmchairIcon } from "@phosphor-icons/react/dist/csr/Armchair";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { ShareNetworkIcon } from "@phosphor-icons/react/dist/csr/ShareNetwork";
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
import { DELIVERY_COPY } from "@/lib/campaign-delivery-copy";
import { campaignName } from "@/lib/campaigns";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { toast } from "@/lib/toast";
import { DeliveryList } from "./delivery-list";

/** A phone shows only the icon of each button. */
const ICONS = { email: EnvelopeSimpleIcon, social: ShareNetworkIcon };

export function DeliveriesSection({ campaign }: { campaign: Campaign }) {
  const { t } = useLocale();
  const router = useRouter();
  const mounted = useMounted();
  const nameId = useId();
  const canChange = useCan(CAPABILITIES.CAMPAIGNS_WRITE) && campaign.status === "active";
  const [naming, setNaming] = useState<CampaignDeliveryKind | null>(null);
  const canRemind = useCan(CAPABILITIES.APPLICATIONS_REVIEW) && canChange;
  const [reminding, setReminding] = useState(false);
  const idOf = (kind: CampaignDeliveryKind) => `${nameId}-${kind}`;

  /** H15: it comes written and with its recipients, to be edited like any other email. */
  async function remind() {
    if (reminding) return;
    setReminding(true);
    try {
      const delivery = await deliveriesApi.create(campaign.id, {
        kind: "email",
        name: t("campaignPlaceReminderName"),
        startFrom: "place_reminder",
      });
      storeDelivery(delivery);
      if (mounted.current) router.push(`/campaigns/${campaign.id}/deliveries/${delivery.id}`);
    } catch (err) {
      const reason = apiErrorText(err, t, t("couldNotCreateCampaignEmail"));
      toast.error(reason, t("newCampaignPlaceReminder"));
    } finally {
      if (mounted.current) setReminding(false);
    }
  }

  async function create(kind: CampaignDeliveryKind, name: string | null) {
    try {
      const delivery = await deliveriesApi.create(campaign.id, {
        kind,
        name: campaignName(name ?? ""),
      });
      storeDelivery(delivery);
      if (!mounted.current) return true;
      // The name is saved: its editor must be gone, or leaving would ask about unsaved changes.
      flushSync(() => setNaming(null));
      router.push(`/campaigns/${campaign.id}/deliveries/${delivery.id}`);
      return true;
    } catch (err) {
      const copy = DELIVERY_COPY[kind];
      toast.error(apiErrorText(err, t, t(copy.createFailed)), t(copy.create));
      return false;
    }
  }

  return (
    <PageSection
      prominent
      title={t("campaignDeliveries")}
      action={
        canChange && (
          <div className="flex flex-wrap gap-2">
            {CAMPAIGN_DELIVERY_KINDS.map((kind) => {
              const Icon = ICONS[kind];
              return (
                <Button
                  key={kind}
                  id={inlineEditorTriggerId(idOf(kind))}
                  variant="outline"
                  aria-expanded={naming === kind}
                  onClick={() => setNaming(kind)}
                >
                  <Icon aria-hidden="true" />
                  {t(DELIVERY_COPY[kind].create)}
                </Button>
              );
            })}
            {canRemind && (
              <Button variant="outline" loading={reminding} onClick={() => void remind()}>
                <ArmchairIcon aria-hidden="true" />
                {t("newCampaignPlaceReminder")}
              </Button>
            )}
          </div>
        )
      }
    >
      {naming && canChange && (
        <div className="grid gap-1 px-1 py-2.5">
          <Label htmlFor={idOf(naming)}>{t(DELIVERY_COPY[naming].name)}</Label>
          <InlineTextForm
            key={naming}
            id={idOf(naming)}
            value={null}
            required
            maxLength={CAMPAIGN_NAME_MAX_LENGTH}
            onSave={(name) => create(naming, name)}
            onClose={() => setNaming(null)}
          />
        </div>
      )}
      <DeliveryList campaignId={campaign.id} canChange={canChange} />
    </PageSection>
  );
}
