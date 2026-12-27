import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { pool } from "../../../db/pool.js";
import { requireAnyCapability } from "../../../lib/capabilities.js";
import { routeAccessOption as routeAccess } from "../../../lib/route-policy.js";

/** H43 */
export function registerEnterpriseInviteOptionsRoute(app: FastifyInstance): void {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const manage = requireAnyCapability(CAPABILITIES.SPONSORS_MANAGE, CAPABILITIES.INVITES_MANAGE);
  const policy = {
    kind: "capability" as const,
    anyOf: [CAPABILITIES.SPONSORS_MANAGE, CAPABILITIES.INVITES_MANAGE],
  };

  api.get(
    "/api/invites/enterprise-options",
    {
      ...routeAccess(policy),
      preHandler: manage,
      schema: {
        response: {
          200: z.object({
            enterprises: z.array(z.object({ id: z.number(), name: z.string() })),
          }),
        },
        summary: "List enterprise invite options",
        description:
          "Lists enterprise names that invitation managers can target without exposing enterprise administration (H43).",
      },
    },
    async () => {
      const { rows } = await pool.query(`SELECT id, name FROM enterprises ORDER BY name ASC`);
      return {
        enterprises: rows.map((row: { id: number; name: string }) => ({
          id: Number(row.id),
          name: row.name,
        })),
      };
    },
  );
}
