import type { FastifyInstance } from "fastify";
import { registerCertificateRoutes } from "./routes.js";

/** #1083 */
export function registerCertificatesModule(app: FastifyInstance): void {
  registerCertificateRoutes(app);
}
