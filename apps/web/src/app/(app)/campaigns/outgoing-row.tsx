"use client";

import type { CampaignOutgoing } from "@hackos/shared/campaigns";
import type { ReactNode } from "react";
import { DeliveryRowState } from "@/components/campaigns/state-badge";
import { MobileLinkRow } from "@/components/common/mobile-row";
import { useLocale } from "@/lib/i18n";
import { channelIcon, channelName } from "./channel";

export const outgoingHref = ({ campaign, id }: CampaignOutgoing) =>
  `/campaigns/${campaign.id}/deliveries/${id}`;

/** The group it was made in, while that says something more than its name. */
export const outgoingGroup = ({ name, campaign }: CampaignOutgoing) =>
  name.startsWith(campaign.name) ? null : campaign.name;

/** An email or a post in any list drawn as rows. */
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
  const group = outgoingGroup(item);
  const Icon = channelIcon(item);
  return (
    <MobileLinkRow title={item.name} href={outgoingHref(item)} control={control}>
      {time && <span className="tabular-nums">{time}</span>}
      <span className="inline-flex gap-1">
        <Icon aria-hidden="true" className="size-3.5" />
        {channelName(item, t)}
      </span>
      {group && <span>{group}</span>}
      {!isTemplate && <DeliveryRowState delivery={item} />}
    </MobileLinkRow>
  );
}
