import type { PoolClient } from "pg";

/** Two people changing the brand of an edition go one after the other. */
export async function lockBrand(client: PoolClient): Promise<void> {
  await client.query(
    "SELECT pg_advisory_xact_lock(hashtext('edition_brand'), hashtext(current_edition()))",
  );
}
