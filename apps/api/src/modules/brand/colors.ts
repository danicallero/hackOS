import {
  BRAND_COLORS,
  type BrandColorChanges,
  type BrandColors,
  brandColorsUnderDark,
  unreadableBrandPairs,
} from "@hackos/shared/brand-colors";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { FastifyRequest } from "fastify";
import type { PoolClient } from "pg";
import { type Queryable, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { BadRequestError } from "../../runtime/errors.js";
import { lockBrand } from "./lock.js";

/** The ones the edition has chosen; the templates have a value for the rest. */
export async function readBrandColors(db: Queryable): Promise<BrandColors> {
  const { rows } = await db.query<{ color: keyof BrandColors; value: string }>(
    `SELECT color, value FROM edition_brand_colors
      WHERE event_key = current_edition() AND color = ANY($1::text[]) ORDER BY color`,
    [BRAND_COLORS],
  );
  return Object.fromEntries(rows.map(({ color, value }) => [color, value]));
}

async function saveColors(client: PoolClient, changes: BrandColorChanges): Promise<void> {
  const [colors, values] = [Object.keys(changes), Object.values(changes)];
  await client.query(
    `DELETE FROM edition_brand_colors c USING unnest($1::text[], $2::text[]) AS change(color, value)
      WHERE c.event_key = current_edition() AND c.color = change.color AND change.value IS NULL`,
    [colors, values],
  );
  await client.query(
    `INSERT INTO edition_brand_colors (color, value)
     SELECT color, value FROM unnest($1::text[], $2::text[]) AS change(color, value)
      WHERE value IS NOT NULL
     ON CONFLICT (event_key, color) DO UPDATE SET value = excluded.value`,
    [colors, values],
  );
}

/** Two people can change two colors at once, so each change is checked with the rest as they are. */
export async function changeBrandColors(
  req: FastifyRequest,
  actorId: number,
  changes: BrandColorChanges,
): Promise<BrandColors> {
  return withTransaction(async (client) => {
    await lockBrand(client);
    const before = await readBrandColors(client);
    const changed = Object.fromEntries(
      Object.entries(changes).filter(
        ([color, value]) => (before[color as keyof BrandColors] ?? null) !== value,
      ),
    ) as BrandColorChanges;
    if (Object.keys(changed).length === 0) {
      req.domainUnchanged = true;
      return before;
    }
    await saveColors(client, changed);
    const after = await readBrandColors(client);
    const underDark = brandColorsUnderDark(after);
    if (underDark.length > 0) {
      throw new BadRequestError("The dark color must be darker than these", {
        code: ERROR_REASONS.BRAND_DARK_TOO_LIGHT,
        colors: underDark,
      });
    }
    const pairs = unreadableBrandPairs(after);
    if (pairs.length > 0) {
      throw new BadRequestError("Texts would be hard to read in these colors", {
        code: ERROR_REASONS.BRAND_COLORS_UNREADABLE,
        pairs,
      });
    }
    await audit(client, {
      actorId,
      entityType: "brand_colors",
      entityId: "colors",
      action: "updated",
      before,
      // `null` for what goes back to the default: the history shows only the fields in `after`.
      after: { ...changed, ...after },
    });
    return after;
  });
}
