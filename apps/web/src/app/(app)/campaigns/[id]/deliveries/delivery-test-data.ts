import type { CampaignAudience, CampaignAudienceOptions } from "@hackos/shared/campaign-audience";
import type {
  Campaign,
  CampaignAsset,
  CampaignDeliveryDetail,
  CampaignEmail,
  CampaignEmailContent,
} from "@hackos/shared/campaigns";
import { ApiError } from "@/lib/api";

const at = "2026-12-01T10:00:00.000Z";

export const text = (changes: Partial<CampaignEmailContent> = {}): CampaignEmailContent => ({
  subject: "Doors open",
  preheader: null,
  format: "markdown",
  body: "See you there",
  ...changes,
});

export const campaign = (status: Campaign["status"] = "active"): Campaign => ({
  id: 7,
  name: "Launch",
  objective: null,
  isTemplate: false,
  status,
  createdAt: at,
  updatedAt: at,
});

export const audience: CampaignAudience = {
  version: 1,
  include: [{ type: "attendance", kinds: ["participant"] }],
  exclude: [],
};

export const audienceOptions: CampaignAudienceOptions = {
  edition: { eventKey: "e2027", name: "E2027" },
  pastEditions: [],
  canUsePastEditions: false,
  canUseApplications: true,
  applications: [],
  roles: [],
};

export const image = (id: number, changes: Partial<CampaignAsset> = {}) =>
  ({
    id,
    campaignId: 7,
    kind: "image",
    origin: "uploaded",
    madeFrom: null,
    mimeType: "image/png",
    fileName: `poster-${id}.png`,
    status: "active",
    ...changes,
  }) as CampaignAsset;

const inEnglish = (): CampaignEmail => ({ en: text() });

export function delivery(
  email: CampaignEmail = inEnglish(),
  changes: Partial<CampaignDeliveryDetail> = {},
): CampaignDeliveryDetail {
  return {
    id: 5,
    campaignId: 7,
    kind: "email",
    name: "Welcome",
    status: "draft",
    revision: 3,
    author: { name: "Alba", surname: "Rey" },
    approval: null,
    createdAt: at,
    updatedAt: at,
    items: [],
    email,
    audience,
    send: null,
    scheduledSend: null,
    plannedOn: null,
    problems: [],
    ...changes,
  };
}

export const approved = (email?: CampaignEmail, changes: Partial<CampaignDeliveryDetail> = {}) =>
  delivery(email, {
    status: "approved",
    revision: 4,
    approval: {
      by: { name: "Noa", surname: "Lago" },
      at,
      unpublishedResult: false,
      hiddenCompany: false,
    },
    ...changes,
  });

export const listOf = <Item>(...items: Item[]) => ({ items, total: items.length });
export const refusal = (code: string, status = 409, details: object = {}) =>
  new ApiError(status, "conflict", "raw", { code, ...details });
