import type { CampaignAudience } from "@hackos/shared/campaign-audience";
import type {
  CampaignAsset,
  CampaignDelivery,
  CampaignDeliveryDetail,
  CampaignDeliveryKind,
  CampaignDeliveryPage,
  CampaignDeliveryProblem,
  CampaignEmail,
  CampaignEmailContent,
  CampaignEmailPreview,
  CampaignEmailStart,
  CampaignMention,
  CampaignPlacement,
} from "@hackos/shared/campaigns";
import {
  CAMPAIGN_EMAIL_PREHEADER_MAX_LENGTH,
  CAMPAIGN_EMAIL_SUBJECT_MAX_LENGTH,
} from "@hackos/shared/campaigns";
import { EMAIL_CONTENT_LENGTH } from "@hackos/shared/email-content";
import type { Language } from "@hackos/shared/locale";
import { api } from "@/lib/api";
import { audienceFits, sameAudience } from "@/lib/campaign-audience";
import { showsImage } from "@/lib/campaign-email-body";
import { CAMPAIGN_LIST_KEY, OUTGOING_KEY } from "@/lib/campaigns";
import { LANGS } from "@/lib/i18n";
import { expireServerStatePrefix, type ServerStateKey, writeServerState } from "@/lib/server-state";

export const DELIVERY_PAGE_SIZE = 50;

const listPrefix = (campaignId: number) => ["campaigns", "deliveries", campaignId, "list"] as const;
export const deliveryListKey = (campaignId: number, offset: number): ServerStateKey => [
  ...listPrefix(campaignId),
  offset,
];
export const deliveryKey = (campaignId: number, deliveryId: number): ServerStateKey => [
  "campaigns",
  "deliveries",
  campaignId,
  "record",
  deliveryId,
];

/** What a person decides: the text of each language, the files all of them share, and who gets it. */
export interface EmailDraftContent {
  email: CampaignEmail;
  files: CampaignAsset[];
  /** Null while nobody chose. A group can wait for its values here, but not in the API. */
  audience: CampaignAudience | null;
}

export const deliveryItems = (files: readonly CampaignAsset[]) =>
  files.map(({ id }) => ({ assetId: id }));

type DeliveryId = Pick<CampaignDelivery, "campaignId" | "id">;

const deliveriesPath = (campaignId: number) => `/api/campaigns/${campaignId}/deliveries`;
export const deliveryPath = ({ campaignId, id }: DeliveryId) =>
  `${deliveriesPath(campaignId)}/${id}`;

export interface PostChanges {
  items?: { assetId: number; altText?: string }[];
  post?: {
    channelId: string;
    placement: CampaignPlacement;
    language: Language;
    text: string;
    thread?: { title: string; tagIds: string[] };
    /** With its name only on LinkedIn, where the text has it. */
    mentions?: (Pick<CampaignMention, "kind" | "id"> & { name?: string })[];
  };
}

/** What is hidden and only goes out if the approver says so (H45, H60). */
export type HiddenFact = "result" | "company";

export const deliveriesApi = {
  list: (campaignId: number, offset: number, signal?: AbortSignal) =>
    api.get<CampaignDeliveryPage>(deliveriesPath(campaignId), {
      signal,
      query: { limit: DELIVERY_PAGE_SIZE, offset },
    }),
  get: (delivery: DeliveryId, signal?: AbortSignal) =>
    api.get<CampaignDeliveryDetail>(deliveryPath(delivery), { signal }),
  create: (
    campaignId: number,
    delivery: {
      kind: CampaignDeliveryKind;
      name: string;
      items?: NonNullable<PostChanges["items"]>;
      startFrom?: CampaignEmailStart;
      copyFrom?: { campaignId: number; deliveryId: number };
    },
  ) => api.post<CampaignDeliveryDetail>(deliveriesPath(campaignId), delivery),
  rename: (delivery: DeliveryId, basedOn: number, name: string) =>
    api.patch<CampaignDeliveryDetail>(deliveryPath(delivery), { basedOn, name }),
  save: (
    delivery: DeliveryId,
    basedOn: number,
    changes: (EmailChanges | PostChanges) & { name?: string },
  ) => api.patch<CampaignDeliveryDetail>(deliveryPath(delivery), { basedOn, ...changes }),
  plan: (delivery: DeliveryId, plannedOn: string | null) =>
    api.put<CampaignDeliveryDetail>(`${deliveryPath(delivery)}/plan`, { plannedOn }),
  approve: (delivery: DeliveryId, revision: number, confirmed: readonly HiddenFact[] = []) =>
    api.post<CampaignDeliveryDetail>(`${deliveryPath(delivery)}/approve`, {
      revision,
      ...(confirmed.includes("result") && { confirmUnpublishedResult: true }),
      ...(confirmed.includes("company") && { confirmHiddenCompany: true }),
    }),
  withdraw: (delivery: DeliveryId) =>
    api.post<CampaignDeliveryDetail>(`${deliveryPath(delivery)}/withdraw-approval`),
  askCompany: (delivery: DeliveryId, enterpriseId: number) =>
    api.post<CampaignDeliveryDetail>(`${deliveryPath(delivery)}/company-reviews`, { enterpriseId }),
  stopAskingCompany: (delivery: DeliveryId, enterpriseId: number) =>
    api.delete<CampaignDeliveryDetail>(`${deliveryPath(delivery)}/company-reviews/${enterpriseId}`),
  cancel: (delivery: DeliveryId) =>
    api.post<CampaignDeliveryDetail>(`${deliveryPath(delivery)}/cancel`),
  remove: (delivery: DeliveryId) => api.delete<void>(deliveryPath(delivery)),
  preview: (
    delivery: DeliveryId,
    body: {
      language: Language;
      content: CampaignEmailContent;
      items: { assetId: number }[];
      placeLink: boolean;
    },
    signal: AbortSignal,
  ) => api.post<CampaignEmailPreview>(`${deliveryPath(delivery)}/email-preview`, body, { signal }),
};

/** After a change: the open record repaints and the list is read again on the next visit. */
export function storeDelivery(delivery: CampaignDeliveryDetail): void {
  writeServerState(deliveryKey(delivery.campaignId, delivery.id), delivery);
  expireServerStatePrefix(listPrefix(delivery.campaignId));
  expireServerStatePrefix(OUTGOING_KEY);
  expireServerStatePrefix(CAMPAIGN_LIST_KEY);
}

export const contentOf = ({
  email = {},
  items,
  audience = null,
}: CampaignDeliveryDetail): EmailDraftContent => ({
  email,
  files: items.map(({ asset }) => asset),
  audience,
});

const comparable = (content: CampaignEmailContent | undefined) =>
  content && [content.subject, content.preheader || null, content.format, content.body];

export const sameEmail = (left?: CampaignEmailContent, right?: CampaignEmailContent): boolean =>
  JSON.stringify(comparable(left)) === JSON.stringify(comparable(right));

export const sameFiles = (
  left: readonly CampaignAsset[],
  right: readonly CampaignAsset[],
): boolean => JSON.stringify(deliveryItems(left)) === JSON.stringify(deliveryItems(right));

export const sameDraft = (left: EmailDraftContent, right: EmailDraftContent): boolean =>
  sameFiles(left.files, right.files) &&
  sameAudience(left.audience, right.audience) &&
  LANGS.every((language) => sameEmail(left.email[language], right.email[language]));

export interface EmailChanges {
  items?: { assetId: number }[];
  email?: Partial<Record<Language, CampaignEmailContent | null>>;
  audience?: CampaignAudience | null;
}

/**
 * What the person changed since `from`, on top of `latest`: nothing of someone else's goes but the
 * languages both wrote, or the audience if both chose it. A file that one of them removed stays
 * while a language shows it.
 */
export function rebaseDraft(
  from: EmailDraftContent,
  to: EmailDraftContent,
  latest: EmailDraftContent,
): EmailDraftContent {
  const email: CampaignEmail = Object.fromEntries(
    LANGS.map((language) => [
      language,
      (sameEmail(from.email[language], to.email[language]) ? latest : to).email[language],
    ]),
  );
  const has = (files: readonly CampaignAsset[], id: number) => files.some((file) => file.id === id);
  const added = to.files.filter(({ id }) => !has(latest.files, id));
  const files = [...latest.files, ...added].filter(
    ({ id }) =>
      !has(from.files, id) ||
      (has(to.files, id) && has(latest.files, id)) ||
      LANGS.some((language) => showsImage(email[language]?.body ?? "", id)),
  );
  const { audience } = sameAudience(from.audience, to.audience) ? latest : to;
  return { email, files, audience };
}

export function emailChanges(from: EmailDraftContent, to: EmailDraftContent): EmailChanges {
  const languages = LANGS.filter(
    (language) => !sameEmail(from.email[language], to.email[language]),
  );
  return {
    ...(!sameFiles(from.files, to.files) && { items: deliveryItems(to.files) }),
    ...(!sameAudience(from.audience, to.audience) && { audience: to.audience }),
    ...(languages.length > 0 && {
      email: Object.fromEntries(
        languages.map((language) => [language, to.email[language] ?? null]),
      ),
    }),
  };
}

const ABOUT_AUDIENCE: readonly CampaignDeliveryProblem["reason"][] = [
  "audience_missing",
  "audience_unavailable",
];

export const audienceProblems = (problems: readonly CampaignDeliveryProblem[]) =>
  problems.filter(({ reason }) => ABOUT_AUDIENCE.includes(reason));

export type EmailField = "subject" | "body";

const FIELD_OF: Partial<Record<CampaignDeliveryProblem["reason"], EmailField>> = {
  subject_missing: "subject",
  body_missing: "body",
  body_invalid: "body",
  image_not_attached: "body",
  image_without_alt: "body",
};

/** `problems` are about what is saved: one goes away as soon as its field is written again. */
export function standingProblems(
  delivery: CampaignDeliveryDetail,
  draft: EmailDraftContent,
): CampaignDeliveryProblem[] {
  const saved = contentOf(delivery);
  return delivery.problems.filter(({ language, reason, assetId }) => {
    if (assetId !== null) return draft.files.some(({ id }) => id === assetId);
    if (ABOUT_AUDIENCE.includes(reason)) return sameAudience(saved.audience, draft.audience);
    const field = FIELD_OF[reason];
    if (!language || !field) return sameDraft(saved, draft);
    const before = saved.email[language];
    const now = draft.email[language];
    if (!before || !now) return false;
    if (field === "subject") return before.subject === now.subject;
    return (
      before.body === now.body &&
      before.format === now.format &&
      (reason !== "image_not_attached" || sameFiles(saved.files, draft.files))
    );
  });
}

export const problemsOfField = (
  problems: readonly CampaignDeliveryProblem[],
  language: Language,
  field: EmailField,
) =>
  problems.filter((problem) => problem.language === language && FIELD_OF[problem.reason] === field);

/** A draft can hold a text that is too long, but the API does not store it. */
export const fitsInEmail = ({ subject, preheader, format, body }: CampaignEmailContent): boolean =>
  subject.length <= CAMPAIGN_EMAIL_SUBJECT_MAX_LENGTH &&
  (preheader ?? "").length <= CAMPAIGN_EMAIL_PREHEADER_MAX_LENGTH &&
  body.length <= EMAIL_CONTENT_LENGTH[format];

/** Whether the API would store all of it. */
export const draftFits = ({ email, audience }: EmailDraftContent): boolean =>
  audienceFits(audience) &&
  LANGS.every((language) => {
    const content = email[language];
    return !content || fitsInEmail(content);
  });
