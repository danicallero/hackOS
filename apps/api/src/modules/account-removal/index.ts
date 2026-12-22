import type { FastifyInstance } from "fastify";
import { registerReviewFixtureRoutes } from "./routes/review-fixtures.js";
import { registerUnverifiedRemovalRoutes } from "./routes/unverified-removal.js";
import "./worker.js";

export function registerAccountRemovalModule(app: FastifyInstance): void {
  registerUnverifiedRemovalRoutes(app);
  registerReviewFixtureRoutes(app);
}
