import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { pool } from "../../../db/pool.js";
import {
  getRequestAuthorizationContext,
  requireCapability,
  userHasCapability,
} from "../../../lib/capabilities.js";
import { routeAccessOption as routeAccess } from "../../../lib/route-policy.js";
import { NotFoundError, UnauthorizedError } from "../../../runtime/errors.js";
import {
  exportAuditLog,
  queryAuditActionVocabulary,
  queryAuditEntry,
  queryAuditLog,
} from "../audit-service.js";
import { auditExportSchema, auditIdParamsSchema, auditQuerySchema } from "../schemas.js";

/** H19: a project's name is for whoever may read projects, not for every reader of the log. */
async function auditViewer(req: FastifyRequest) {
  return {
    canReadProjects: await userHasCapability(
      getRequestAuthorizationContext(req),
      CAPABILITIES.PROJECTS_READ,
    ),
  };
}

/** H53 */
export function registerAuditRoutes(app: FastifyInstance): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    "/api/audit",
    {
      ...routeAccess({ kind: "capability", capability: CAPABILITIES.AUDIT_READ }),
      preHandler: requireCapability(CAPABILITIES.AUDIT_READ),
      schema: {
        summary: "Query audit log",
        description:
          "Filtered H53 audit trail. Includes executor type, verified actor, initiating user for automatic work, changed field names, safe operational snapshots and server-generated request correlation. Badge IDs and email/reference identifiers remain visible as operational evidence; private notes, answers and authentication secrets are minimized. Known automatic actions use System for executor and source, including legacy entries. search ignores case and accents and matches people (who did it, who started it or who it is about) and things by their current name; actorQuery only matches who did it or started it. about is the history of one thing with its own page (role, room, queue, project, application, response, as kind:id) or of the settings (settings). area is a part of the product; events takes comma-separated entityType:action pairs. sensitive keeps permission and role changes, exports, deletions and edition changes. subjectUserId matches entries about one person, whatever entity they are stored under. userId matches entries about, by or initiated by one person. requestId groups related actions. names maps kind:id to the current name of everything the entries mention: gone marks what no longer exists, hidden what the reader may not see. about holds the references only the database knows.",
        querystring: auditQuerySchema,
      },
    },
    async (req) => {
      const { limit, offset, ...rest } = req.query;
      return queryAuditLog(pool, { ...rest, limit, offset }, await auditViewer(req));
    },
  );

  typedApp.post(
    "/api/audit/export",
    {
      ...routeAccess({
        kind: "capability",
        capability: CAPABILITIES.AUDIT_READ,
        edition: "global",
      }),
      preHandler: requireCapability(CAPABILITIES.AUDIT_READ),
      schema: {
        summary: "Export the filtered audit log",
        description:
          "The newest entries that match the filters of GET /api/audit, at most 5,000, in the same shape; total says how many match. The client writes the file, so its sentences are in the reader's language. Audited (H53).",
        body: auditExportSchema,
      },
    },
    async (req) => {
      if (req.userId == null) throw new UnauthorizedError();
      return exportAuditLog(pool, req.userId, req.body, await auditViewer(req));
    },
  );

  typedApp.get(
    "/api/audit/actions",
    {
      ...routeAccess({ kind: "capability", capability: CAPABILITIES.AUDIT_READ }),
      preHandler: requireCapability(CAPABILITIES.AUDIT_READ),
      schema: {
        summary: "List audit action/entity-type vocabulary",
        description:
          "Distinct {action, entityType} pairs actually present in audit_log, used to populate the audit log's Action and Entity type filter dropdowns without guessing exact strings.",
      },
    },
    async () => {
      const items = await queryAuditActionVocabulary(pool);
      return { items };
    },
  );

  typedApp.get(
    "/api/audit/:id",
    {
      ...routeAccess({ kind: "capability", capability: CAPABILITIES.AUDIT_READ }),
      preHandler: requireCapability(CAPABILITIES.AUDIT_READ),
      schema: {
        summary: "Get one audit log entry",
        description:
          "One privacy-minimized H53 audit entry with the names of everything it mentions, the other entries of the same request (related) and the closest entries about the same thing (nearby). Historical missing context remains unknown.",
        params: auditIdParamsSchema,
      },
    },
    async (req) => {
      const result = await queryAuditEntry(pool, req.params.id, await auditViewer(req));
      if (!result) throw new NotFoundError("Audit log entry not found");
      return result;
    },
  );
}
