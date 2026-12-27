import type { FastifyInstance } from "fastify";
import { routeAccessOption } from "../../lib/route-policy.js";
import { AppError } from "../../runtime/errors.js";
import { readMailReport } from "../notifications/ses-events/mail-report.js";
import {
  confirmSubscription,
  readSnsMessage,
  type SnsMessage,
} from "../notifications/ses-events/sns-message.js";
import { recordMailReport } from "./delivery-results.js";

/** The most an SNS message can weigh. */
const MAX_BYTES = 256 * 1024;

async function handleMessage(message: SnsMessage, log: FastifyInstance["log"]): Promise<void> {
  if (message.Type === "Notification") {
    const report = readMailReport(message.Message);
    if (report) await recordMailReport(report);
    return;
  }
  if (message.Type === "SubscriptionConfirmation") await confirmSubscription(message.Token);
  log.info({ type: message.Type }, "Amazon SNS changed the subscription to email events");
}

export async function registerCampaignEmailEventRoutes(app: FastifyInstance): Promise<void> {
  // Its own scope: SNS sends JSON as text/plain, and the signature needs the text as it came.
  await app.register(async (scope) => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser(
      "*",
      { parseAs: "buffer", bodyLimit: MAX_BYTES },
      (_req, body, done) => done(null, body),
    );
    // The status alone would not say what is wrong in the AWS side.
    scope.addHook("onError", async (req, _reply, error) => {
      if (error instanceof AppError) req.log.warn({ reason: error.message }, "Email event refused");
    });
    scope.post(
      "/api/campaigns/email-events",
      {
        ...routeAccessOption({
          kind: "token",
          policy: "sns-signature",
          edition: "global",
        }),
        schema: {
          summary: "Receive what Amazon SES reports about email",
          description:
            "Amazon SNS calls it with the events of the SES configuration set: deliveries, bounces, complaints and rejections. The only credential is the signature of the message, version 2, from the topic in `MAIL_SES_EVENTS_TOPIC_ARN`: 401 for another topic, another certificate address or a signature that does not match, 400 for anything else that is not such a message, 413 over 256 KB, and 503 when the variable is missing or Amazon does not answer. It confirms its own subscription. Events of messages that are not of a campaign, repeated ones and ones that say nothing new get the same 202. A complaint takes back the person's consent to promotional email, and a permanent bounce stops it for that address, both audited. No address is stored (H51, H52, #1420).",
        },
      },
      async (req, reply) => {
        const message = await readSnsMessage(req.body as Buffer, req.ip);
        await handleMessage(message, req.log);
        return reply.code(202).send({ ok: true });
      },
    );
  });
}
