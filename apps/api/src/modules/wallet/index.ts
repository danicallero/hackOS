import type { FastifyInstance } from "fastify";
import { registerWalletAdminRoutes } from "./wallet-admin.routes.js";
import { scheduleWalletOperations } from "./wallet-operations.js";
import { scheduleWalletRoleRefresh } from "./wallet-role-refresh.js";
import "./wallet-sync.js";

export async function registerWalletModule(app: FastifyInstance): Promise<void> {
  registerWalletAdminRoutes(app);
  await scheduleWalletOperations();
  await scheduleWalletRoleRefresh();
}
