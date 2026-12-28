import { randomBytes } from "node:crypto";

import type pg from "pg";

import { config } from "../../config.js";

import { audit } from "../../lib/audit.js";
import { getEventName, getEventTimezone } from "../../lib/event-info.js";

import { translateEmail } from "../../lib/i18n.js";
import { NotFoundError } from "../../runtime/errors.js";

import { webUrl } from "../account-removal/unverified-removal.js";

import { notify } from "../notifications/service.js";

import { type EmailPayload, normalizeLanguage } from "../notifications/templates.js";

import { recordRejection } from "./internal.js";

import type { ApplicationRow, ResponseRow } from "./types.js";

/**
 * H15: only this response's token is superseded; the same user can hold an acceptance on another
 * form whose link must keep working.
 */
export async function issueConfirmationToken(
  client: pg.PoolClient,
  response: { id: number; user_id: number },
  app: ApplicationRow,
  email: string,
): Promise<string> {
  await client.query(
    `UPDATE email_verification_tokens SET used_at = now()
     WHERE type = 'spot_confirmation' AND used_at IS NULL
       AND id = (SELECT confirmation_token_id FROM application_responses WHERE id = $1)`,
    [response.id],
  );
  const token = randomBytes(32).toString("base64url");
  const { rows } = await client.query(
    `INSERT INTO email_verification_tokens (token, type, email, user_id, expires_at)
     VALUES ($1, 'spot_confirmation', $2, $3, now() + make_interval(hours => $4))
     RETURNING id`,
    [token, email, response.user_id, app.confirmation_window_hours],
  );
  await client.query(`UPDATE application_responses SET confirmation_token_id = $1 WHERE id = $2`, [
    rows[0].id,
    response.id,
  ]);
  return token;
}

interface UserComms {
  email: string;
  name: string | null;
  language: string;
}

export async function loadUserComms(client: pg.PoolClient, userId: number): Promise<UserComms> {
  const { rows } = await client.query(
    `SELECT email, name, language FROM users
      WHERE id = $1 AND account_state = 'active'`,
    [userId],
  );
  if (!rows[0]) throw new NotFoundError("User not found");
  return rows[0];
}

/** H14 */
export async function sendOne(
  client: pg.PoolClient,
  actorId: number,
  resp: ResponseRow,
  app: ApplicationRow,
): Promise<string | null> {
  const user = await loadUserComms(client, resp.user_id);
  if (resp.status === "rejected_internal" && resp.return_on_send) {
    await sendReturnedRejection(client, actorId, resp, app, user);
    return null;
  }
  if (resp.status === "waitlist_internal") {
    await sendWaitlisted(client, actorId, resp, app, user);
    return null;
  }
  let token: string | null = null;
  const isAccepted = resp.status === "accepted_internal";
  const sentStatus = isAccepted ? "accepted" : "rejected";
  if (isAccepted) {
    token = await issueConfirmationToken(client, resp, app, user.email);
  }
  await client.query(
    `UPDATE application_responses SET status = $2, decision_sent_at = now() WHERE id = $1`,
    [resp.id, sentStatus],
  );
  await enqueueDecisionEmailRow(
    client,
    resp.user_id,
    user,
    app,
    sentStatus as "accepted" | "rejected",
    token,
    resp.rejection_reason,
  );
  await audit(client, {
    actorId,
    entityType: "application_response",
    entityId: resp.id,
    action: "decision_sent",
    after: { decision: sentStatus },
  });
  return token;
}

/** H11/H13 */
export async function notifyWaitlisted(
  client: pg.PoolClient,
  resp: Pick<ResponseRow, "user_id">,
  app: ApplicationRow,
  user: UserComms,
): Promise<void> {
  await notify(client, {
    userId: resp.user_id,
    category: "application",
    channels: ["in_app", "email", "push"],
    payload: {
      template: "application.waitlisted",
      applicationId: app.id,
      recipient: user.email,
      language: user.language,
      vars: {
        name: user.name ?? "",
        applicationName: app.name,
        eventName: await getEventName(client),
        applicationUrl: webUrl(`/my-applications/${app.id}`),
      },
    },
  });
}

/** H13/H14 */
async function sendWaitlisted(
  client: pg.PoolClient,
  actorId: number,
  resp: ResponseRow,
  app: ApplicationRow,
  user: UserComms,
): Promise<void> {
  await client.query(
    `UPDATE application_responses SET status = 'waitlist', decision_sent_at = now() WHERE id = $1`,
    [resp.id],
  );
  await notifyWaitlisted(client, resp, app, user);
  await audit(client, {
    actorId,
    entityType: "application_response",
    entityId: resp.id,
    action: "decision_sent",
    before: { status: "waitlist_internal" },
    after: { decision: "waitlist", status: "waitlist" },
  });
}

/**
 * H12/H14: the draft can be resubmitted even after the form closes; the rejection is kept for the
 * re-review (H13).
 */
async function sendReturnedRejection(
  client: pg.PoolClient,
  actorId: number,
  resp: ResponseRow,
  app: ApplicationRow,
  user: UserComms,
): Promise<void> {
  await recordRejection(client, resp, actorId, true);
  await client.query(
    `UPDATE application_responses
        SET status = 'draft', return_on_send = false, submitted_at = NULL,
            allow_resubmit_after_close = true, auto_accept_on_resubmit = false,
            draft_reminders_sent = 0, draft_reminded_at = NULL
      WHERE id = $1`,
    [resp.id],
  );
  const vars: Record<string, string> = {
    name: user.name ?? "",
    applicationName: app.name,
    eventName: await getEventName(client),
    applicationUrl: webUrl(`/my-applications/${app.id}`),
    rejectionDetails: resp.rejection_reason
      ? translateEmail(
          "mail.application.decision.rejectionDetails",
          normalizeLanguage(user.language),
          {
            reason: resp.rejection_reason,
          },
        )
      : "",
  };
  await client.query(
    `INSERT INTO notification_outbox (user_id, category, channel, payload)
     VALUES ($1, 'application', 'email', $2::jsonb)`,
    [
      resp.user_id,
      JSON.stringify({
        template: "application.returned",
        recipient: user.email,
        language: user.language,
        vars,
      } satisfies EmailPayload),
    ],
  );
  await audit(client, {
    actorId,
    entityType: "application_response",
    entityId: resp.id,
    action: "decision_sent",
    before: { status: "rejected_internal" },
    after: { decision: "returned", status: "draft" },
  });
}

export async function enqueueDecisionEmailRow(
  client: pg.PoolClient,
  userId: number,
  user: UserComms,
  app: ApplicationRow,
  decision: "accepted" | "rejected",
  confirmToken: string | null,
  rejectionReason: string | null = null,
): Promise<void> {
  const payload = await decisionNotificationPayload(
    client,
    user,
    app,
    decision,
    confirmToken,
    rejectionReason,
  );
  await client.query(
    `INSERT INTO notification_outbox (user_id, category, channel, payload)
     VALUES ($1, 'application', 'email', $2::jsonb)`,
    [userId, JSON.stringify(payload)],
  );
}

/** H14, H15: goes through the H51 dispatcher so the applicant's channel preferences apply. */
export async function enqueueDecisionNotificationRows(
  client: pg.PoolClient,
  userId: number,
  user: UserComms,
  app: ApplicationRow,
  decision: "accepted" | "rejected",
  confirmToken: string | null,
): Promise<void> {
  await notify(client, {
    userId,
    category: "application",
    channels: ["in_app", "email", "push"],
    payload: await decisionNotificationPayload(client, user, app, decision, confirmToken),
  });
}

/** H14, H15 */
export function formatConfirmationDeadline(at: Date, language: string, timeZone: string): string {
  return new Intl.DateTimeFormat(language, {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
    timeZoneName: "short",
  }).format(at);
}

async function decisionNotificationPayload(
  client: pg.PoolClient,
  user: UserComms,
  app: ApplicationRow,
  decision: "accepted" | "rejected",
  confirmToken: string | null,
  rejectionReason: string | null = null,
): Promise<EmailPayload & { applicationId: number }> {
  const language = normalizeLanguage(user.language);
  const eventName = await getEventName(client);
  let decisionDetails = "";
  let confirmationExpiresAt: string | undefined;
  let confirmationTimeZone: string | undefined;
  if (decision === "accepted" && confirmToken) {
    const { rows } = await client.query<{ expires_at: Date }>(
      "SELECT expires_at FROM email_verification_tokens WHERE token = $1 AND type = 'spot_confirmation'",
      [confirmToken],
    );
    if (!rows[0]) throw new NotFoundError("Confirmation token not found");
    confirmationExpiresAt = rows[0].expires_at.toISOString();
    confirmationTimeZone = await getEventTimezone(client);
    const deadline = formatConfirmationDeadline(rows[0].expires_at, language, confirmationTimeZone);
    decisionDetails = translateEmail("mail.application.decision.confirmationDetails", language, {
      confirmUrl: `${config.WEB_URL}/applications/confirm#token=${confirmToken}`,
      declineUrl: `${config.WEB_URL}/applications/decline#token=${confirmToken}`,
      deadlineNotice: translateEmail("mail.application.decision.confirmationDeadline", language, {
        deadline,
      }),
    });
  }
  const rejectionDetails =
    decision === "rejected" && rejectionReason
      ? translateEmail("mail.application.decision.rejectionDetails", language, {
          reason: rejectionReason,
        })
      : "";
  return {
    template: "application.decision",
    applicationId: app.id,
    recipient: user.email,
    language: user.language,
    vars: {
      name: user.name ?? "",
      applicationName: app.name,
      eventName,
      decision,
      decisionDetails,
      rejectionDetails,
      confirmationExpiresAt,
      confirmationTimeZone,
    },
  };
}
