import type { FastifyInstance } from "fastify";
import { registerNameCatalogRoutes } from "./name-catalog.js";

export function registerDegreeRoutes(app: FastifyInstance): void {
  registerNameCatalogRoutes(app, {
    table: "university_degrees",
    fieldKind: "degree",
    noun: "degree",
    auditEntityType: "university_degree",
    plural: "degrees",
    proposalRateLimitName: "degree-proposal",
  });
}
