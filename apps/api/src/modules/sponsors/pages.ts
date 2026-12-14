import { CAPABILITIES } from "@hackos/shared/capabilities";
import { i18nTextSchema } from "@hackos/shared/questions";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { requireCapability } from "../../lib/capabilities.js";
import { BadRequestError, UnauthorizedError } from "../../lib/errors.js";
import { routeAccessOption as access } from "../../lib/route-policy.js";
import { requireSponsorPortalAccess } from "./access.js";

const SPONSOR_PAGE_KEYS = ["challenges", "merch", "schedule"] as const;
type SponsorPageKey = (typeof SPONSOR_PAGE_KEYS)[number];

const params = z.object({ page: z.enum(SPONSOR_PAGE_KEYS) });
const update = z
  .object({ body: i18nTextSchema.optional(), shared: z.boolean().optional() })
  .strict()
  .refine((value) => value.body !== undefined || value.shared !== undefined, {
    message: "no fields to update",
  });

async function readPage(db: Queryable, page: SponsorPageKey, lock = false) {
  const { rows } = await db.query(
    `SELECT body, shared FROM sponsor_page_instructions
      WHERE event_key = current_edition() AND page_key = $1${lock ? " FOR UPDATE" : ""}`,
    [page],
  );
  return {
    body: { en: "", es: "", gl: "", ...rows[0]?.body },
    shared: rows[0]?.shared === true,
  };
}

export async function isSponsorPageShared(page: SponsorPageKey): Promise<boolean> {
  return (await readPage(pool, page)).shared;
}

export function registerSponsorPageRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();
  r.get(
    "/api/sponsor-pages/:page",
    {
      ...access({ kind: "contextual", policy: "sponsor-portal-access" }),
      preHandler: requireSponsorPortalAccess,
      schema: {
        params,
        summary: "Read a sponsor planning page",
        description:
          "Returns the organisation's trilingual instructions for the page in the viewed edition, and whether sponsor representatives can read other companies' entries there (H71).",
      },
    },
    async (req) => readPage(pool, req.params.page),
  );
  r.put(
    "/api/sponsor-pages/:page",
    {
      ...access({ kind: "capability", capability: CAPABILITIES.SPONSORS_MANAGE }),
      preHandler: requireCapability(CAPABILITIES.SPONSORS_MANAGE),
      schema: {
        params,
        body: update,
        summary: "Update a sponsor planning page",
        description:
          "Sets the page's trilingual instructions, its sharing with other companies, or both, for the viewed edition; an omitted field keeps its value. `schedule` carries instructions only and rejects `shared` (H68). Sponsor managers only (H71).",
      },
    },
    async (req) => {
      const actorId = req.userId;
      if (actorId == null) throw new UnauthorizedError();
      const { page } = req.params;
      if (page === "schedule" && req.body.shared !== undefined)
        throw new BadRequestError("This page has no sharing switch");
      return withTransaction(async (client) => {
        // The row must exist before it can be locked, or two first writes would audit a stale `before`.
        await client.query(
          `INSERT INTO sponsor_page_instructions (page_key) VALUES ($1)
           ON CONFLICT (event_key, page_key) DO NOTHING`,
          [page],
        );
        const before = await readPage(client, page, true);
        const after = { ...before, ...req.body };
        await client.query(
          `UPDATE sponsor_page_instructions SET body = $2::jsonb, shared = $3
            WHERE event_key = current_edition() AND page_key = $1`,
          [page, JSON.stringify(after.body), after.shared],
        );
        await audit(client, {
          actorId,
          entityType: "sponsor_page_instructions",
          entityId: page,
          action: "updated",
          before,
          after,
        });
        return after;
      });
    },
  );
}
