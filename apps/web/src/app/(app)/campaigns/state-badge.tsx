"use client";

import { StatusBadge } from "@/components/common/status-badge";
import type { CampaignState } from "@/lib/campaign-delivery-copy";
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
