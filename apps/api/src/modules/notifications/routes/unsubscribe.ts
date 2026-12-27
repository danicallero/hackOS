import { createHash } from "node:crypto";
import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { withTransaction } from "../../../db/pool.js";
import { keyByIp, rateLimitGuard } from "../../../lib/rate-limit.js";
import { routeAccessOption as routeAccess } from "../../../lib/route-policy.js";
import { broadcast } from "../../../lib/sse.js";
import { stopPromotionalMail, undoPromotionalStop } from "../promotional-consent.js";
import {
  oneClickUnsubscribeBodySchema,
  unsubscribeBodySchema,
  unsubscribeParamsSchema,
} from "../schemas.js";
import { readUnsubscribeToken, unsubscribePageUrl } from "../unsubscribe-link.js";

const access = routeAccess({
  kind: "token",
  policy: "promotional-unsubscribe",
  edition: "global",
});

const pageLimit = rateLimitGuard("unsubscribe-page", { windowSeconds: 60, max: 30 }, keyByIp);
// Mail providers send every one-click request from a few addresses, so one address may carry many
// people: the strict limit follows the link instead.
const oneClickAddressLimit = rateLimitGuard(
  "unsubscribe-one-click",
  { windowSeconds: 60, max: 600 },
  keyByIp,
);
const oneClickLinkLimit = rateLimitGuard(
  "unsubscribe-one-click-link",
  { windowSeconds: 60, max: 10 },
  (req) =>
    createHash("sha256")
      .update((req.params as { token: string }).token)
      .digest("hex"),
);

/** The same event a change in the settings sends (H51). */
async function announceChange(userId: number, changed: boolean): Promise<void> {
  if (!changed) return;
  await broadcast(
    `${SSE_TOPICS.USER_PREFIX}${userId}`,
    EVENTS.USER_NOTIFICATION_PREFERENCES_CHANGED,
    {},
  );
}

async function stop(token: string, via: "email_link" | "one_click") {
  const userId = readUnsubscribeToken(token);
  const changed = await withTransaction((db) => stopPromotionalMail(db, userId, via));
  await announceChange(userId, changed);
  return { subscribed: false };
}

/** H51, #1420: unsubscribing works signed out, from the link in a promotional email. */
export async function registerUnsubscribeRoutes(app: FastifyInstance): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    "/api/unsubscribe",
    {
      ...access,
      preHandler: pageLimit,
      schema: {
        summary: "Stop promotional email from an email link",
        description:
          "The confirmation page's button (H51, #1420). Needs no session: the signed token names the account and serves only for this. Always answers `subscribed: false`, whether it was already off or the account no longer exists; repeating it changes nothing. 404 unsubscribe_link_invalid for a token hackOS did not sign. Rate limited to 30/min per IP. Audited. POST so the token never appears in a URL.",
        body: unsubscribeBodySchema,
      },
    },
    async (req) => stop(req.body.token, "email_link"),
  );

  typedApp.post(
    "/api/unsubscribe/undo",
    {
      ...access,
      preHandler: pageLimit,
      schema: {
        summary: "Undo an unsubscribe made from an email link",
        description:
          "Restores the consent the person had given in their settings, within an hour of an unsubscribe made from the link or the mail app (H51, #1420). Answers `subscribed: false` when there is nothing to restore: the account never consented, the hour passed, the choice was made in the settings, or the account no longer exists. Rate limited with the unsubscribe page. Audited.",
        body: unsubscribeBodySchema,
      },
    },
    async (req) => {
      const userId = readUnsubscribeToken(req.body.token);
      const restored = await withTransaction((db) => undoPromotionalStop(db, userId));
      await announceChange(userId, restored);
      return { subscribed: restored };
    },
  );

  typedApp.get(
    "/api/unsubscribe/:token",
    {
      ...access,
      schema: {
        summary: "Open the unsubscribe page",
        description:
          "Mail apps without one-click support open the List-Unsubscribe address in a browser. It only redirects to the web page that asks for confirmation: link scanners that follow it unsubscribe no one (H51, #1420).",
        params: unsubscribeParamsSchema,
      },
    },
    async (req, reply) => reply.redirect(unsubscribePageUrl(req.params.token)),
  );

  await app.register(registerOneClickRoute);
}

/** Its own scope: the body is neither JSON nor an upload. */
async function registerOneClickRoute(scope: FastifyInstance): Promise<void> {
  scope.removeAllContentTypeParsers();
  scope.addContentTypeParser(
    "*",
    { parseAs: "string", bodyLimit: 2048 },
    (_req: FastifyRequest, body: string | Buffer, done) => done(null, body),
  );
  scope.withTypeProvider<ZodTypeProvider>().post(
    "/api/unsubscribe/:token",
    {
      ...access,
      preHandler: [oneClickAddressLimit, oneClickLinkLimit],
      schema: {
        summary: "One-click unsubscribe",
        description:
          "The RFC 8058 request a mail app sends for a promotional email's List-Unsubscribe-Post header: `List-Unsubscribe=One-Click`, url-encoded or multipart. Same effect and answer as POST /api/unsubscribe. Rate limited to 10/min per link and 600/min per IP, because mail providers send it from few addresses (H51, #1420).",
        params: unsubscribeParamsSchema,
        body: oneClickUnsubscribeBodySchema,
        consumes: ["application/x-www-form-urlencoded", "multipart/form-data"],
      },
    },
    async (req) => stop(req.params.token, "one_click"),
  );
}
