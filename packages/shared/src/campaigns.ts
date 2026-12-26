/** #1420: the campaign contract shared by the API and the web. */
export const CAMPAIGN_STATUSES = ["active", "archived"] as const;

export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

export const CAMPAIGN_NAME_MAX_LENGTH = 120;
export const CAMPAIGN_OBJECTIVE_MAX_LENGTH = 2000;

export interface Campaign {
  id: number;
  name: string;
  objective: string | null;
  status: CampaignStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignPage {
  items: Campaign[];
  total: number;
}

export const CAMPAIGN_NETWORKS = ["instagram", "linkedin", "x"] as const;

export type CampaignNetwork = (typeof CAMPAIGN_NETWORKS)[number];

/** A social account of the organization, connected at the provider. */
export interface CampaignChannel {
  /** The provider's id. */
  id: string;
  network: CampaignNetwork;
  name: string;
  status: "connected" | "needs_reconnection";
}

export interface CampaignChannelList {
  items: CampaignChannel[];
}
