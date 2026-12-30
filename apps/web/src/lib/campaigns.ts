import type { Campaign, CampaignPage, CampaignStatus } from "@hackos/shared/campaigns";
import { api } from "@/lib/api";
import { OUTGOING_KEY } from "@/lib/campaign-outgoing";
import { expireServerStatePrefix, type ServerStateKey, writeServerState } from "@/lib/server-state";

export const CAMPAIGN_PAGE_SIZE = 50;

export const CAMPAIGN_LIST_KEY = ["campaigns", "list"] as const;
export const campaignListKey = (status: CampaignStatus, offset: number): ServerStateKey => [
  ...CAMPAIGN_LIST_KEY,
  status,
  offset,
];
/** What a new email, post or piece can go in. */
export const campaignChoicesKey: ServerStateKey = [...CAMPAIGN_LIST_KEY, "choices"];
export const campaignKey = (id: number): ServerStateKey => ["campaigns", "record", id];

export const campaignsApi = {
  list: (status: CampaignStatus, offset: number, signal?: AbortSignal) =>
    api.get<CampaignPage>("/api/campaigns", {
      signal,
      query: { status, limit: CAMPAIGN_PAGE_SIZE, offset },
    }),
  /** The newest 200, the most the API gives at once. */
  choices: (signal?: AbortSignal) =>
    api.get<CampaignPage>("/api/campaigns", { signal, query: { status: "active", limit: 200 } }),
  get: (id: number, signal?: AbortSignal) => api.get<Campaign>(`/api/campaigns/${id}`, { signal }),
  create: (body: { name: string; objective: string | null }) =>
    api.post<Campaign>("/api/campaigns", body),
  update: (id: number, patch: { name?: string; objective?: string | null }) =>
    api.patch<Campaign>(`/api/campaigns/${id}`, patch),
  setStatus: (id: number, status: CampaignStatus) =>
    api.post<Campaign>(`/api/campaigns/${id}/${status === "archived" ? "archive" : "restore"}`),
};

/** After a change: its open page repaints and the lists are read again on the next visit. */
export function storeCampaign(campaign: Campaign): void {
  writeServerState(campaignKey(campaign.id), campaign);
  expireServerStatePrefix(CAMPAIGN_LIST_KEY);
  expireServerStatePrefix(OUTGOING_KEY);
}

/** The API refuses control characters, which a name pasted from a spreadsheet can carry. */
export function campaignName(value: string): string {
  return value.replace(/\p{Cc}/gu, " ").trim();
}
