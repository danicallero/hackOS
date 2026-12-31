"use client";

import type { CampaignOutgoing } from "@hackos/shared/campaigns";
import type { ReactNode } from "react";
import { MobileLinkRow } from "@/components/common/mobile-row";
import { DELIVERY_KIND, deliveryState, NETWORK } from "@/lib/campaign-delivery-copy";
import { type Translate, useLocale } from "@/lib/i18n";
import { CampaignStateBadge } from "./state-badge";

export const outgoingHref = ({ campaign, id }: CampaignOutgoing) =>
  `/campaigns/${campaign.id}/deliveries/${id}`;

/** A post is told by its network, which says more than that it is a post. */
const channelName = ({ kind, network }: CampaignOutgoing, t: Translate) =>
  network ? NETWORK[network] : t(DELIVERY_KIND[kind]);

/** An email or a post in any list, with the group it was made in while that says something more. */
export function OutgoingRow({
  item,
  time,
  isTemplate = false,
  control,
}: {
  item: CampaignOutgoing;
  time?: string | null;
  /** A template is always a draft, so its state says nothing. */
  isTemplate?: boolean;
  control?: ReactNode;
}) {
  const { t } = useLocale();
  const group = item.campaign.name;
  return (
    <MobileLinkRow title={item.name} href={outgoingHref(item)} control={control}>
      {time && <span className="tabular-nums">{time}</span>}
      <span>{channelName(item, t)}</span>
      {!item.name.startsWith(group) && <span>{group}</span>}
      {!isTemplate && <CampaignStateBadge state={deliveryState(item)} />}
    </MobileLinkRow>
  );
}
