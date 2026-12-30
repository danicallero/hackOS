import type {
  Campaign,
  CampaignPage,
  CampaignStarter,
  CampaignStarterState,
  CampaignStatus,
} from "@hackos/shared/campaigns";
import { api } from "@/lib/api";
import { OUTGOING_KEY } from "@/lib/campaign-outgoing";
import { expireServerStatePrefix, type ServerStateKey, writeServerState } from "@/lib/server-state";

export const CAMPAIGN_PAGE_SIZE = 50;

export const CAMPAIGN_LIST_KEY = ["campaigns", "list"] as const;
/** Archived campaigns and templates are together: there are few, and both are restored there. */
export type CampaignView = "active" | "templates" | "archived";
const VIEW_QUERY = {
  active: { status: "active" },
  templates: { status: "active", template: "true" },
  archived: { status: "archived", template: "all" },
} as const;

export const campaignListKey = (view: CampaignView, offset: number): ServerStateKey => [
  ...CAMPAIGN_LIST_KEY,
  view,
  offset,
];
/** What a new email, post or piece can go in. */
export const campaignChoicesKey: ServerStateKey = [...CAMPAIGN_LIST_KEY, "choices"];
export const templateChoicesKey: ServerStateKey = [...CAMPAIGN_LIST_KEY, "template-choices"];
export const startersKey: ServerStateKey = [...CAMPAIGN_LIST_KEY, "starters"];
export const campaignKey = (id: number): ServerStateKey => ["campaigns", "record", id];

export const campaignsApi = {
  list: (view: CampaignView, offset: number, signal?: AbortSignal) =>
    api.get<CampaignPage>("/api/campaigns", {
      signal,
      query: { ...VIEW_QUERY[view], limit: CAMPAIGN_PAGE_SIZE, offset },
    }),
  /** The newest 200, the most the API gives at once. */
  choices: (signal?: AbortSignal) =>
    api.get<CampaignPage>("/api/campaigns", { signal, query: { status: "active", limit: 200 } }),
  templateChoices: (signal?: AbortSignal) =>
    api.get<CampaignPage>("/api/campaigns", {
      signal,
      query: { ...VIEW_QUERY.templates, limit: 200 },
    }),
  copy: (id: number, body: { name: string; isTemplate: boolean }) =>
    api.post<Campaign>(`/api/campaigns/${id}/copy`, body),
  starters: (signal?: AbortSignal) =>
    api.get<{ items: CampaignStarterState[] }>("/api/campaigns/starters", { signal }),
  addStarter: (starter: CampaignStarter) =>
    api.post<Campaign>(`/api/campaigns/starters/${starter}`),
  get: (id: number, signal?: AbortSignal) => api.get<Campaign>(`/api/campaigns/${id}`, { signal }),
  create: (body: { name: string; objective: string | null; isTemplate?: boolean }) =>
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
