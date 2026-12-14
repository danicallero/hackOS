import type { FastifyInstance } from "fastify";
import { registerNameCatalogRoutes } from "./name-catalog.js";

export function registerUniversityRoutes(app: FastifyInstance): void {
  registerNameCatalogRoutes(app, {
    table: "universities",
    fieldKind: "university",
    noun: "university",
    auditEntityType: "university",
    plural: "universities",
    proposalRateLimitName: "university-proposal",
  });
}
