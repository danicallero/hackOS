import type { CampaignEmailPurpose } from "@hackos/shared/campaign-audience";
import { config } from "../../config.js";
import type { Queryable } from "../../db/pool.js";

/** H14, H15: an acceptance that was not sent yet is not a place, so it tells nothing. */
export const hasPlaceSql = (response: string) => `${response}.status IN ('accepted', 'confirmed')`;

/** Where a person sees their applications, and gives a place back after signing in. */
export const applicationsUrl = () => `${config.WEB_URL}/my-applications`;

const notStartedSql = `EXISTS (SELECT 1 FROM editions e
  WHERE e.event_key = $1 AND (e.starts_at IS NULL OR e.starts_at > now()))`;

/**
 * H15, H51: where this person gives back the place an application gave them, or undefined when they
 * have none, the event has started or the email is a promotional one.
 */
export async function placeLinkOf(
  db: Queryable,
  {
    userId,
    eventKey,
    purpose,
  }: { userId: number; eventKey: string; purpose: CampaignEmailPurpose },
): Promise<string | undefined> {
  if (purpose !== "event") return undefined;
  const { rows } = await db.query<{ id: number }>(
    `SELECT a.id FROM application_responses r JOIN applications a ON a.id = r.application_id
      WHERE a.event_key = $1 AND r.user_id = $2 AND ${hasPlaceSql("r")} AND ${notStartedSql}`,
    [eventKey, userId],
  );
  const [place, another] = rows;
  if (!place) return undefined;
  return another ? applicationsUrl() : `${applicationsUrl()}/${place.id}`;
}

/** For a preview or a test, which are nobody's copy: what somebody with a place would see. */
export async function samplePlaceLink(
  db: Queryable,
  eventKey: string,
  purpose: CampaignEmailPurpose,
): Promise<string | undefined> {
  if (purpose !== "event") return undefined;
  const { rows } = await db.query<{ upcoming: boolean }>(`SELECT ${notStartedSql} AS upcoming`, [
    eventKey,
  ]);
  return rows[0]?.upcoming ? applicationsUrl() : undefined;
}
