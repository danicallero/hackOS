import { pool, type Queryable } from "../../db/pool.js";

/** The request's edition (X-Edition or current). */
export async function currentEventKey(db: Queryable = pool): Promise<string> {
  const { rows } = await db.query<{ event_key: string }>("SELECT current_edition() AS event_key");
  return rows[0]?.event_key ?? "default";
}
