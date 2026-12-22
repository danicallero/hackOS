import type { FastifyInstance } from "fastify";
import { registerGithubRoutes, registerGithubWebhook } from "./routes.js";

export async function registerGithubModule(app: FastifyInstance): Promise<void> {
  registerGithubRoutes(app);
  await registerGithubWebhook(app);
}
