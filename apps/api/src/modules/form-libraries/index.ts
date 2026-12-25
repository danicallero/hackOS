import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { requireAuth, requireCapability } from "../../lib/capabilities.js";
import { registerDuplicateRoutes } from "../../lib/catalog-duplicates.js";
import { mergeSourceIds } from "../../lib/catalog-merge.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { routeAccessOption } from "../../lib/route-policy.js";
import { NotFoundError } from "../../runtime/errors.js";
import { curateLibraryValues, readLibraryUsage } from "./service.js";

const params = z.object({ id: z.uuid() });
const name = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .transform((value) => value.replace(/\s+/g, " "));
const body = z.object({
  renames: z.array(z.object({ id: z.number().int().positive(), name })).default([]),
  deleteIds: z.array(z.number().int().positive()).default([]),
  merge: z
    .object({
      sourceIds: mergeSourceIds,
      targetId: z.number().int().positive(),
    })
    .optional(),
});

async function ownedLibrary(
  db: Queryable,
  project: boolean,
  requested: { id: string; applicationId?: unknown },
  userId: number | null,
  lock = "",
) {
  const { rows } = await db.query(
    `SELECT l.*,u.is_test_account AS fixture FROM form_libraries l JOIN users u ON u.id=$4 WHERE l.id=$1 AND l.project=$2 AND l.application_id IS NOT DISTINCT FROM $3 ${lock}`,
    [requested.id, project, requested.applicationId ?? null, userId],
  );
  if (!rows[0]) throw new NotFoundError("Field library not found");
  return rows[0];
}

export function registerFormLibrariesModule(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  r.get(
    "/api/form-libraries/:id",
    {
      preHandler: requireAuth,
      ...routeAccessOption({ kind: "authenticated" }),
      schema: {
        params,
        summary: "Read a question library",
        description:
          "Authenticated catalog for one dynamic question. Entries are scoped to the caller’s fixture boundary. No per-user proposal or selection limit (H11/H16).",
      },
    },
    async (q) => {
      const exists = await pool.query(`SELECT 1 FROM form_libraries WHERE id=$1`, [q.params.id]);
      if (!exists.rowCount) throw new NotFoundError("Field library not found");
      const { rows } = await pool.query(
        `SELECT id,name FROM form_library_values WHERE library_id=$1 AND is_test_account=(SELECT is_test_account FROM users WHERE id=$2) ORDER BY lower(name),id`,
        [q.params.id, q.userId],
      );
      return { items: rows };
    },
  );
  r.post(
    "/api/form-libraries/:id/proposals",
    {
      preHandler: [requireAuth, idempotencyGuard],
      ...routeAccessOption({ kind: "authenticated", edition: "global" }),
      schema: {
        params,
        body: z.object({ name }),
        summary: "Propose a question library value",
        description:
          "Creates or reuses a case-insensitive normalized value in this question only. No quota on how many values a participant may propose. Audited atomically (H11/H16/H53).",
      },
    },
    async (q) =>
      withTransaction(async (db) => {
        const locked = await db.query(`SELECT id FROM form_libraries WHERE id=$1 FOR UPDATE`, [
          q.params.id,
        ]);
        if (!locked.rowCount) throw new NotFoundError("Field library not found");
        const { rows } = await db.query(
          `INSERT INTO form_library_values(library_id,name,is_test_account) SELECT $1,$2,is_test_account FROM users WHERE id=$3 ON CONFLICT(library_id,lower(name),is_test_account) DO UPDATE SET name=form_library_values.name RETURNING id,name`,
          [q.params.id, q.body.name, q.userId],
        );
        await audit(db, {
          actorId: q.userId,
          entityType: "form_library",
          entityId: q.params.id,
          action: "propose",
          after: { id: rows[0].id, name: rows[0].name },
        });
        return rows[0];
      }),
  );
  for (const project of [true, false]) {
    const capability = project ? CAPABILITIES.PROJECTS_EDIT : CAPABILITIES.APPLICATIONS_MANAGE;
    const path = project
      ? "/api/projects/form/libraries/:id/manage"
      : "/api/applications/:applicationId/libraries/:id/manage";
    const pathParams = project
      ? params
      : params.extend({ applicationId: z.coerce.number().int().positive() });
    r.get(
      path,
      {
        preHandler: requireCapability(capability),
        ...routeAccessOption({ kind: "capability", capability }),
        schema: {
          params: pathParams,
          summary: "List a question library with its usage",
          description:
            "Every value of one field belonging to this form, with `usage`: how many working answers pick it (application drafts, or projects of editions that are not closed). It is the number of answers a merge would move; submissions and closed editions keep the original names and are not counted (H11/H16).",
        },
      },
      async (q) => {
        const library = await ownedLibrary(pool, project, q.params, q.userId);
        const [{ rows }, usage] = await Promise.all([
          pool.query<{ id: number; name: string }>(
            `SELECT id,name FROM form_library_values WHERE library_id=$1 AND is_test_account=$2 ORDER BY lower(name),id`,
            [library.id, library.fixture],
          ),
          readLibraryUsage(pool, library),
        ]);
        return { items: rows.map((row) => ({ ...row, usage: usage.get(row.name) ?? 0 })) };
      },
    );
    r.post(
      path,
      {
        preHandler: [requireCapability(capability), idempotencyGuard],
        ...routeAccessOption({ kind: "capability", capability, edition: "global" }),
        schema: {
          params: pathParams,
          body,
          summary: "Curate a question library in bulk",
          description:
            "Renames, deletes or merges values for one field belonging to this form. A merge moves the working answers of every value in `sourceIds` to `targetId` and collapses repeated answers. 400 `library_merge_target_selected` when the target is among the sources; 404 `library_value_not_found` when a value no longer exists, and then nothing changes. Submitted snapshots and closed-edition project answers are preserved. Locks the catalog and audits the whole batch in one transaction (H11/H16/H53).",
        },
      },
      async (q) =>
        withTransaction(async (db) => {
          const library = await ownedLibrary(db, project, q.params, q.userId, "FOR UPDATE OF l");
          const values = await db.query(
            `SELECT id,name FROM form_library_values WHERE library_id=$1 AND is_test_account=$2 ORDER BY id FOR UPDATE`,
            [library.id, library.fixture],
          );
          const before = await curateLibraryValues(db, library, values.rows, q.body);
          await audit(db, {
            actorId: q.userId,
            entityType: "form_library",
            entityId: q.params.id,
            action: "curate",
            before,
            after: q.body,
          });
          return { ok: true };
        }),
    );
    registerDuplicateRoutes(app, {
      path,
      params: pathParams,
      capability,
      library: "form_library_values",
      table: "form_library_values",
      auditEntityType: "form_library",
      scope: async (db, req) => {
        const library = await ownedLibrary(db, project, pathParams.parse(req.params), req.userId);
        return {
          where: "library_id = $1 AND is_test_account = $2",
          params: [library.id, library.fixture],
          auditEntityId: library.id,
        };
      },
    });
  }
}
