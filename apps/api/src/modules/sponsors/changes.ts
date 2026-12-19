import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { pool } from "../../db/pool.js";
import { routeAccessOption as access } from "../../lib/route-policy.js";
import { requireEnterpriseAccess } from "./access.js";

const enterpriseParam = { source: "params", field: "id" } as const;

interface ChangeRow {
  kind: "challenge" | "activity" | "merch";
  id: number | null;
  at: string;
  editor_id: number | null;
  name: string | null;
  surname: string | null;
}

/**
 * The latest version of each record a company keeps in the viewed edition, with its editor
 * (H73, H74). A removed or erased account is no longer named.
 */
async function latestChanges(enterpriseId: number): Promise<ChangeRow[]> {
  const { rows } = await pool.query<ChangeRow>(
    `WITH latest AS (
       (SELECT DISTINCT ON (v.challenge_id) 'challenge' AS kind, v.challenge_id AS id,
               v.created_at AS at, v.editor_id
          FROM challenge_versions v
          JOIN challenges c ON c.id = v.challenge_id
          JOIN sponsors author ON author.id = c.author
         WHERE author.enterprise_id = $1 AND c.event_key = current_edition()
         ORDER BY v.challenge_id, v.created_at DESC, v.id DESC)
       UNION ALL
       (SELECT DISTINCT ON (v.activity_id) 'activity', v.activity_id, v.created_at, v.editor_id
          FROM sponsor_activity_versions v
          JOIN sponsor_activities a ON a.id = v.activity_id
         WHERE a.enterprise_id = $1 AND a.event_key = current_edition()
         ORDER BY v.activity_id, v.id DESC)
       UNION ALL
       (SELECT 'merch', NULL::int, v.created_at, v.editor_id
          FROM sponsor_merch_versions v
         WHERE v.enterprise_id = $1 AND v.event_key = current_edition()
         ORDER BY v.id DESC
         LIMIT 1)
     )
     SELECT l.kind, l.id, l.at, l.editor_id,
            u.name, u.surname
       FROM latest l
       LEFT JOIN users u ON u.id = l.editor_id
            AND u.account_state = 'active' AND u.anonymized_at IS NULL`,
    [enterpriseId],
  );
  return rows;
}

const change = z.object({
  at: z.string(),
  editor: z.object({ id: z.number(), name: z.string() }).nullable(),
});

function toChange(row: ChangeRow) {
  const name = [row.name, row.surname].filter(Boolean).join(" ").trim();
  return {
    at: new Date(row.at).toISOString(),
    editor: row.editor_id != null && name ? { id: row.editor_id, name } : null,
  };
}

export function registerEnterpriseChangeRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();
  r.get(
    "/api/enterprises/:id/changes",
    {
      ...access({ kind: "contextual", policy: "enterprise-access", resource: enterpriseParam }),
      preHandler: requireEnterpriseAccess(enterpriseParam),
      schema: {
        params: z.object({ id: z.coerce.number().int().positive() }),
        summary: "Latest change to each company record",
        description:
          "Who last changed each of the company's challenges and activities, and its merchandising as a whole, and when, in the viewed edition (H73, H74). Readable by the company's representatives and sponsor managers. `editor` is null when the account was removed.",
        response: {
          200: z.object({
            challenges: z.array(change.extend({ id: z.number() })),
            activities: z.array(change.extend({ id: z.number() })),
            merch: change.nullable(),
          }),
        },
      },
    },
    async (req) => {
      const rows = await latestChanges(req.params.id);
      const byKind = (kind: ChangeRow["kind"]) =>
        rows
          .filter((row) => row.kind === kind)
          .map((row) => ({ id: Number(row.id), ...toChange(row) }));
      const merch = rows.find((row) => row.kind === "merch");
      return {
        challenges: byKind("challenge"),
        activities: byKind("activity"),
        merch: merch ? toChange(merch) : null,
      };
    },
  );
}
