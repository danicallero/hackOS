import type { FastifyInstance, FastifyRequest } from "fastify";
import { consumeRateLimit } from "../../lib/rate-limit.js";
import { routeAccessOption } from "../../lib/route-policy.js";
import { UnauthorizedError } from "../../runtime/errors.js";
import { lookSoon } from "./publication-state.js";
import { socialUnavailable } from "./social/channels.js";
import { zernioProvider } from "./social/index.js";
import { SocialProviderError, type SocialWebhookEvent } from "./social/provider.js";

/** Zernio cuts its events at about 125 KB. */
const BODY_LIMIT = 256 * 1024;
/** Longer than a signature is valid, so a copy of an event is either known or refused. */
const REMEMBER_SECONDS = 15 * 60;

function readEvent(req: FastifyRequest): SocialWebhookEvent {
  const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  try {
    return zernioProvider().readWebhook(rawBody, req.headers);
  } catch (error) {
    if (!(error instanceof SocialProviderError)) throw error;
    throw error.code === "provider_not_configured"
      ? socialUnavailable(error)
      : new UnauthorizedError("Invalid webhook signature");
  }
}

/**
 * #1420: it only makes the next look come sooner. The event is not believed, nothing it says is
 * saved, and without it the worker gets to the same state by asking. This scope keeps the raw body
 * for the signature.
 */
export async function registerSocialWebhook(app: FastifyInstance): Promise<void> {
  await app.register(async (scoped) => {
    scoped.addContentTypeParser("application/json", { parseAs: "buffer" }, (_req, body, done) =>
      done(null, body),
    );
    scoped.post(
      "/api/campaigns/channels/webhook",
      {
        bodyLimit: BODY_LIMIT,
        ...routeAccessOption({
          kind: "token",
          policy: "social-provider-webhook-signature",
          edition: "global",
        }),
        schema: {
          summary: "Social provider webhook",
          description:
            "The social provider says that something happened to a post. The signature over the raw body is the only credential: 401 when it is not valid or is more than 5 minutes old, 413 over 256 KB and 503 without `ZERNIO_WEBHOOK_SECRET`. The event only makes hackOS ask the provider sooner; a repeated one, or one about a post that is not ours, does nothing. The answer is 202 before the provider is asked (#1420).",
        },
      },
      async (req, reply) => {
        const { id, post } = readEvent(req);
        const once = { windowSeconds: REMEMBER_SECONDS, max: 1 };
        const { allowed: isNew } = await consumeRateLimit("social-webhook-event", id, once);
        if (post && isNew) await lookSoon(post);
        return reply.code(202).send({ ok: true });
      },
    );
  });
}
