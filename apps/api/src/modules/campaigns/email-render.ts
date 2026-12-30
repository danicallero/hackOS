import { createHash } from "node:crypto";
import {
  type CampaignDeliveryDetail,
  type CampaignDeliveryItem,
  type CampaignDeliveryProblem,
  type CampaignEmailContent,
  type CampaignEmailPreview,
  campaignEmailLanguage,
} from "@hackos/shared/campaigns";
import { EMAIL_CONTENT_WARNINGS, type EmailContent } from "@hackos/shared/email-content";
import { LANGS, type Language } from "@hackos/shared/locale";
import { BadRequestError } from "../../runtime/errors.js";
import { parseEmailContent } from "../notifications/email-content/index.js";
import { type PersonalParts, renderRichEmail } from "../notifications/rich-email.js";
import { renderEmailFooter } from "../notifications/templates.js";
import { deliveryNotReady } from "./delivery-errors.js";
import { emailImageUrl, worksInEmail } from "./email-images.js";
import { applicationsUrl } from "./place-link.js";

export interface EmailSource extends Pick<CampaignDeliveryDetail, "id" | "email"> {
  items: readonly Pick<CampaignDeliveryItem, "asset">[];
}

const IMAGE_REFERENCE = /^asset:(\d{1,10})$/;

export const emailImages = ({ id, items }: EmailSource): CampaignEmailPreview["images"] =>
  items
    .filter(({ asset }) => worksInEmail(asset))
    .map(({ asset }) => ({ assetId: asset.id, url: emailImageUrl(id, asset.id) }));

/** Hostile input takes up to a second to read, and every read, approval and send needs it. */
const REMEMBERED_BODIES = 50;
const remembered = new Map<string, EmailContent | BadRequestError>();

function parse(source: EmailSource, { format, body }: CampaignEmailContent) {
  const urls = new Map(emailImages(source).map(({ assetId, url }) => [assetId, url]));
  const addressOf = (written: string) =>
    urls.get(Number(IMAGE_REFERENCE.exec(written)?.[1])) ?? null;
  try {
    return parseEmailContent(body, format, addressOf);
  } catch (error) {
    if (error instanceof BadRequestError) return error;
    throw error;
  }
}

/** What the body becomes, or why it cannot be read. */
function read(source: EmailSource, content: CampaignEmailContent): EmailContent | BadRequestError {
  const assetIds = source.items.map(({ asset }) => asset.id);
  const key = createHash("sha256")
    .update(JSON.stringify([source.id, assetIds, content.format, content.body]))
    .digest("base64");
  const result = remembered.get(key) ?? parse(source, content);
  remembered.delete(key);
  remembered.set(key, result);
  const [oldest] = remembered.keys();
  if (remembered.size > REMEMBERED_BODIES && oldest) remembered.delete(oldest);
  return result;
}

function bodyProblem(
  source: EmailSource,
  content: CampaignEmailContent,
): CampaignDeliveryProblem["reason"][] {
  if (content.body.trim() === "") return ["body_missing"];
  const result = read(source, content);
  if (result instanceof BadRequestError) return ["body_invalid"];
  const { IMAGE_ADDRESS_UNSUPPORTED, IMAGE_WITHOUT_ALT } = EMAIL_CONTENT_WARNINGS;
  const has = (wanted: string) => result.warnings.some(({ code }) => code === wanted);
  return [
    ...(has(IMAGE_ADDRESS_UNSUPPORTED) ? (["image_not_attached"] as const) : []),
    ...(has(IMAGE_WITHOUT_ALT) ? (["image_without_alt"] as const) : []),
  ];
}

/** Every language that was started has to be whole: somebody would receive it as it is. */
export function emailProblems(source: EmailSource): CampaignDeliveryProblem[] {
  return LANGS.flatMap((language) => {
    const content = source.email?.[language];
    if (!content) return [];
    const reasons: CampaignDeliveryProblem["reason"][] = [
      ...(content.subject === "" ? (["subject_missing"] as const) : []),
      ...bodyProblem(source, content),
    ];
    return reasons.map((reason) => ({ assetId: null, language, reason }));
  });
}

/** The author already says where to give a place back, so the email does not say it twice. */
const linksToApplications = (document: EmailContent["document"]) =>
  JSON.stringify(document).includes(`"href":"${applicationsUrl()}`);

export type DeliveryEmail = Omit<CampaignEmailPreview, "images">;

/**
 * H52, #1420: exactly what a person who reads `wanted` receives, footer included. It says nothing
 * about whether the email may go out: whoever sends it passes the delivery that
 * `lockDeliveryToSend` returns. `person` is the only part that changes between two people.
 */
export function emailFor(
  source: EmailSource,
  wanted: Language,
  person: PersonalParts = {},
): DeliveryEmail {
  const { email = {} } = source;
  const language = campaignEmailLanguage(email, wanted);
  const content = language && email[language];
  if (!content) throw deliveryNotReady([{ assetId: null, reason: "empty" }]);
  const result = read(source, content);
  if (result instanceof BadRequestError) throw result;
  const { subject, preheader } = content;
  const { html, text } = renderRichEmail(
    {
      ...person,
      placeUrl: linksToApplications(result.document) ? undefined : person.placeUrl,
      subject,
      preheader: preheader ?? undefined,
      body: result.document,
    },
    language,
  );
  const wholeText = `${text}\n\n${renderEmailFooter(language)}`;
  return { language, subject, html, text: wholeText, warnings: result.warnings };
}
