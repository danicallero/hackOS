import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireAuth } from "../../../lib/capabilities.js";
import { idempotencyGuard } from "../../../lib/idempotency.js";
import { keyByUser, rateLimitGuard } from "../../../lib/rate-limit.js";
import { routeAccessOption } from "../../../lib/route-policy.js";
import { actorOf } from "../route-access.js";
import { registerDiscordInteractions } from "./interactions.js";
import { readDiscordAccount } from "./link.js";
import { askForSponsorRole } from "./roles.js";

const body = z.object({ token: z.string().min(1).max(1000) }).strict();
const access = routeAccessOption({ kind: "authenticated" });

export async function registerDiscordSponsorRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.post(
    "/api/discord/sponsor-role/account",
    {
      ...access,
      preHandler: requireAuth,
      schema: {
        body,
        response: { 200: z.object({ name: z.string() }) },
        summary: "Whose Discord account a sponsor link is",
        description:
          "The Discord username behind the private link that the bot gives, so the person can check it before they confirm. 400 `discord_link_invalid` when hackOS did not sign it or it is more than two hours old. Stores nothing (H43, #1420).",
      },
    },
    async (req) => ({ name: readDiscordAccount(req.body.token).name }),
  );

  r.post(
    "/api/discord/sponsor-role",
    {
      ...access,
      preHandler: [
        requireAuth,
        rateLimitGuard("discord-sponsor-role", { windowSeconds: 60, max: 10 }, keyByUser),
        idempotencyGuard,
      ],
      schema: {
        body,
        response: { 200: z.object({ status: z.enum(["given", "pending", "waiting"]) }) },
        summary: "Ask for the sponsor role in Discord",
        description:
          "Links the caller with the Discord account of the link, one each, and gives it the sponsor role of the edition's server if the caller represents a company. `pending` means that Discord did not answer and hackOS tries again by itself. `waiting` means that the caller represents no company: whoever manages sponsors is told once, and the role is given when they link them. Leaving the company, or closing the account, takes the role away. 400 `discord_link_invalid`, 409 `discord_sponsors_closed` when the event does not give roles in that server, 409 `discord_account_taken` when another hackOS account uses that Discord account. 10 a minute per person (H43, H53, #1420).",
      },
    },
    async (req) => ({ status: await askForSponsorRole(actorOf(req), req.body.token) }),
  );

  await registerDiscordInteractions(app);
}
