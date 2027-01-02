import type {
  Campaign,
  CampaignPage,
  CampaignStarter,
  CampaignStarterState,
  CampaignStatus,
} from "@hackos/shared/campaigns";
import { CAMPAIGN_NAME_MAX_LENGTH } from "@hackos/shared/campaigns";
import { api } from "@/lib/api";
import { expireServerStatePrefix, type ServerStateKey, writeServerState } from "@/lib/server-state";

export const CAMPAIGN_LIST_KEY = ["campaigns", "list"] as const;
export const templateChoicesKey: ServerStateKey = [...CAMPAIGN_LIST_KEY, "template-choices"];
export const OUTGOING_KEY = ["campaigns", "outgoing"] as const;
export const startersKey: ServerStateKey = [...CAMPAIGN_LIST_KEY, "starters"];
export const campaignKey = (id: number): ServerStateKey => ["campaigns", "record", id];

export const campaignsApi = {
  /** The newest 200, the most the API gives at once. */
  templateChoices: (signal?: AbortSignal) =>
    api.get<CampaignPage>("/api/campaigns", {
      signal,
      query: { status: "active", template: "true", limit: 200 },
    }),
  copy: (id: number, body: { name: string; isTemplate: boolean; plannedOn?: string }) =>
    api.post<Campaign>(`/api/campaigns/${id}/copy`, body),
  starters: (signal?: AbortSignal) =>
    api.get<{ items: CampaignStarterState[] }>("/api/campaigns/starters", { signal }),
  addStarter: (starter: CampaignStarter) =>
    api.post<Campaign>(`/api/campaigns/starters/${starter}`),
  get: (id: number, signal?: AbortSignal) => api.get<Campaign>(`/api/campaigns/${id}`, { signal }),
  /** Only a template. */
  remove: (id: number) => api.delete<void>(`/api/campaigns/${id}`),
  setStatus: (id: number, status: CampaignStatus) =>
    api.post<Campaign>(`/api/campaigns/${id}/${status === "archived" ? "archive" : "restore"}`),
};

/** After deleting one: nothing of it, or of what it had, is painted from before. */
export const forgetCampaign = (): void => expireServerStatePrefix(["campaigns"]);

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

/** One that nobody has named yet takes its name from the first thing written in it. */
export function nameFrom(isUntitled: boolean, text: string | undefined): { name?: string } {
  const line = campaignName((text ?? "").trim().split("\n")[0] ?? "");
  return isUntitled && line ? { name: line.slice(0, CAMPAIGN_NAME_MAX_LENGTH) } : {};
}
