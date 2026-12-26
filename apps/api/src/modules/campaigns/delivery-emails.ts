import { isDeepStrictEqual } from "node:util";
import type {
  CampaignDelivery,
  CampaignDeliveryDetail,
  CampaignEmail,
  CampaignEmailContent,
} from "@hackos/shared/campaigns";
import { LANGS, type Language } from "@hackos/shared/locale";
import type { PoolClient } from "pg";
import type { Queryable } from "../../db/pool.js";
import { deliveryNotEmail } from "./delivery-errors.js";
import type { UpdateDeliveryInput } from "./schemas.js";

export async function readEmail(
  db: Queryable,
  { id, kind }: CampaignDelivery,
): Promise<CampaignEmail | undefined> {
  if (kind !== "email") return undefined;
  const { rows } = await db.query<CampaignEmailContent & { language: Language }>(
    `SELECT language, subject, preheader, format, body FROM campaign_delivery_emails
      WHERE delivery_id = $1 ORDER BY language`,
    [id],
  );
  return Object.fromEntries(rows.map(({ language, ...content }) => [language, content]));
}

export type EmailChange = [Language, CampaignEmailContent | null];

/** The languages whose content is not what the delivery already has; null removes one. */
export function emailChanges(
  { kind, email = {} }: CampaignDeliveryDetail,
  wanted: UpdateDeliveryInput["email"],
): EmailChange[] {
  if (!wanted) return [];
  if (kind !== "email") throw deliveryNotEmail();
  return LANGS.flatMap((language): EmailChange[] => {
    const next = wanted[language];
    const isSame = next === undefined || isDeepStrictEqual(next, email[language] ?? null);
    return isSame ? [] : [[language, next]];
  });
}

export async function saveEmail(
  client: PoolClient,
  deliveryId: number,
  changes: readonly EmailChange[],
): Promise<void> {
  for (const [language, content] of changes) {
    await client.query(
      "DELETE FROM campaign_delivery_emails WHERE delivery_id = $1 AND language = $2",
      [deliveryId, language],
    );
    if (!content) continue;
    const { subject, preheader, format, body } = content;
    await client.query(
      `INSERT INTO campaign_delivery_emails
         (delivery_id, language, subject, preheader, format, body)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [deliveryId, language, subject, preheader, format, body],
    );
  }
}
