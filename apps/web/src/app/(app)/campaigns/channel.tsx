"use client";

import type { CampaignOutgoing } from "@hackos/shared/campaigns";
import type { Icon } from "@phosphor-icons/react";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { ShareNetworkIcon } from "@phosphor-icons/react/dist/csr/ShareNetwork";
import type { FilterDefinition } from "@/components/common/filter-menu";
import { SOCIAL_ICON } from "@/components/profile/social-links";
import { DELIVERY_KIND, NETWORK } from "@/lib/campaign-delivery-copy";
import type { OutgoingKind } from "@/lib/campaign-outgoing";
import type { Translate } from "@/lib/i18n";

type Channel = Pick<CampaignOutgoing, "kind" | "network">;

/** A post is told by its network, which says more than that it is a post. */
export const channelName = ({ kind, network }: Channel, t: Translate) =>
  network ? NETWORK[network] : t(DELIVERY_KIND[kind]);

export function channelIcon({ kind, network }: Channel): Icon {
  if (network) return SOCIAL_ICON[network];
  return kind === "email" ? EnvelopeSimpleIcon : ShareNetworkIcon;
}

export const kindFilter = (
  t: Translate,
  value: OutgoingKind,
  onChange: (kind: OutgoingKind) => void,
): FilterDefinition => ({
  id: "kind",
  label: t("campaignDeliveryKind"),
  icon: EnvelopeSimpleIcon,
  type: "single",
  value,
  resetValue: "all" satisfies OutgoingKind,
  options: [
    { value: "all", label: t("viewAll") },
    { value: "email", label: t("campaignEmails") },
    { value: "social", label: t("campaignPosts") },
  ],
  onChange: (next) => onChange(next as OutgoingKind),
});
