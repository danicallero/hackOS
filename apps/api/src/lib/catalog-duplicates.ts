import type { CAPABILITIES } from "@hackos/shared/capabilities";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { pool, type Queryable, withTransaction } from "../db/pool.js";
import { NotFoundError } from "../runtime/errors.js";
import { audit } from "./audit.js";
import { requireCapability } from "./capabilities.js";
import { mergeSourceIds } from "./catalog-merge.js";
import { type CatalogValue, findDuplicateNames } from "./duplicate-names.js";
import { idempotencyGuard } from "./idempotency.js";
import { routeAccessOption } from "./route-policy.js";

/** The values of `table` that one library shows: `where` numbers its `params` from $1. */
interface LibraryScope {
  where: string;
  params: unknown[];
  auditEntityId?: string;
}

export interface DuplicateLibrary {
  /** Path of the library; the routes hang from it. */
  path: string;
  params?: z.ZodObject;
  capability: (typeof CAPABILITIES)[keyof typeof CAPABILITIES];
  library: "universities" | "degrees" | "help_topics" | "form_library_values";
  table: string;
  auditEntityType: "form_library" | "help_topic" | "university" | "university_degree";
  scope?: (db: Queryable, req: FastifyRequest) => Promise<LibraryScope>;
}

const dismissBody = z.object({ ids: mergeSourceIds.min(2) });
const wholeTable = async (): Promise<LibraryScope> => ({ where: "true", params: [] });

async function suggestDuplicates(
  db: Queryable,
  { library, table }: DuplicateLibrary,
  { where, params }: LibraryScope,
): Promise<number[][]> {
  const { rows: values } = await db.query<CatalogValue>(
    `SELECT id, name FROM ${table} WHERE ${where} ORDER BY lower(name), id`,
    params,
  );
  const { rows: dismissed } = await db.query<{ first_id: number; second_id: number }>(
    `SELECT first_id, second_id FROM library_duplicate_dismissals
      WHERE library = $1 AND first_id = ANY($2::int[])`,
    [library, values.map((value) => value.id)],
  );
  return findDuplicateNames(
    values,
    dismissed.map((pair) => [pair.first_id, pair.second_id] as const),
  );
}

/** Returns whether any pair was new. */
async function dismissDuplicates(
  db: Queryable,
  actorId: number,
  { library, table, auditEntityType }: DuplicateLibrary,
  { where, params, auditEntityId }: LibraryScope,
  requested: readonly number[],
): Promise<boolean> {
  const ids = [...new Set(requested)].sort((a, b) => a - b);
  // Locked so a value merged or deleted meanwhile cannot leave its pairs behind.
  const { rows } = await db.query<{ id: number; name: string }>(
    `SELECT id, name FROM ${table} WHERE ${where} AND id = ANY($${params.length + 1}::int[])
      ORDER BY id FOR SHARE`,
    [...params, ids],
  );
  if (rows.length !== ids.length) {
    const found = new Set(rows.map((row) => row.id));
    throw new NotFoundError("One of the values no longer exists", {
      code: ERROR_REASONS.LIBRARY_VALUE_NOT_FOUND,
      missingIds: ids.filter((id) => !found.has(id)),
    });
  }
  const { rowCount } = await db.query(
    `INSERT INTO library_duplicate_dismissals (library, first_id, second_id)
     SELECT $1, a.id, b.id FROM unnest($2::int[]) a(id) JOIN unnest($2::int[]) b(id) ON a.id < b.id
     ON CONFLICT DO NOTHING`,
    [library, ids],
  );
  if (!rowCount) return false;
  await audit(db, {
    actorId,
    entityType: auditEntityType,
    entityId: auditEntityId ?? (ids[0] as number),
    action: "duplicates_dismissed",
    after: { ids, names: rows.map((row) => row.name) },
  });
  return true;
}

/** H12, H16, H61, H53 */
export function registerDuplicateRoutes(app: FastifyInstance, catalog: DuplicateLibrary): void {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const { path, params, capability, scope = wholeTable } = catalog;
  const paramsSchema = params ? { params } : {};
  r.get(
    `${path}/duplicates`,
    {
      ...routeAccessOption({ kind: "capability", capability }),
      preHandler: requireCapability(capability),
      schema: {
        ...paramsSchema,
        summary: "Suggest duplicate values of a library",
        description:
          "`groups` of value ids that look like the same one: the same words with another accent, case, abbreviation or a typo, or the initials of the others (“UDC”). Initials that can stand for several values come once with each. A group never contains two values that someone said are different. It only suggests: nothing is merged (H12, H16, H61).",
      },
    },
    async (req) => ({ groups: await suggestDuplicates(pool, catalog, await scope(pool, req)) }),
  );
  r.post(
    `${path}/duplicates/dismiss`,
    {
      ...routeAccessOption({ kind: "capability", capability, edition: "global" }),
      preHandler: [requireCapability(capability), idempotencyGuard],
      schema: {
        ...paramsSchema,
        body: dismissBody,
        summary: "Say that values of a library are not duplicates",
        description:
          "Records that all the values in `ids` are different from each other, so no organiser gets two of them in one suggestion again. They can still be merged by hand. 404 `library_value_not_found` when any of them no longer exists, and then nothing changes. Audited once; repeating it changes nothing (H12, H16, H61, H53).",
      },
    },
    async (req, reply) => {
      const changed = await withTransaction(async (client) =>
        dismissDuplicates(
          client,
          req.userId as number,
          catalog,
          await scope(client, req),
          req.body.ids,
        ),
      );
      req.domainUnchanged = !changed;
      return reply.code(204).send();
    },
  );
}
