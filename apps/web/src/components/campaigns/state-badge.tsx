"use client";

import type { CampaignDelivery } from "@hackos/shared/campaigns";
import { StatusBadge } from "@/components/common/status-badge";
import { type CampaignState, deliveryState } from "@/lib/campaign-delivery-copy";
import { useLocale } from "@/lib/i18n";

export function CampaignStateBadge({
  state: { tone, label, icon: Icon },
}: {
  state: CampaignState;
}) {
  const { t } = useLocale();
  return (
    <StatusBadge tone={tone} icon={Icon && <Icon aria-hidden="true" weight="fill" />}>
      {t(label)}
    </StatusBadge>
  );
}

/** docs/design/ui-standard.md §3: most of a list are drafts, so a badge is for the ones that got further. */
export function DeliveryRowState({ delivery }: { delivery: CampaignDelivery }) {
  const { t } = useLocale();
  const state = deliveryState(delivery);
  if (state.tone === "neutral") return <span>{t(state.label)}</span>;
  return <CampaignStateBadge state={state} />;
}
