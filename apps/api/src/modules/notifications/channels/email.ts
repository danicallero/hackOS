import { config } from "../../../config.js";
import type { Queryable } from "../../../db/pool.js";
import { prepareEventReminder } from "../../event/reminder-email.js";
import type { EmailPayload } from "../templates.js";
import { normalizeLanguage, renderEmailFooter, renderEmailTemplate } from "../templates.js";
import { sendViaSmtp } from "./email-adapters/smtp.js";

export interface MailMessage {
  to: string;
  /** Overrides MailConfig.fromAddress/fromName for this message (account emails). */
  from?: { address: string; name: string };
  subject: string;
  html: string;
  text: string;
  attachments?: { filename: string; content: Buffer; cid: string; contentType: string }[];
}

/**
 * Resolved SMTP configuration used by the email channel.
 *
 * H52: the relay is fixed at deploy time via env vars (config.MAIL_PROVIDER
 * and SMTP settings, see src/config.ts). Relay settings are an ops change
 * (env + restart), not a runtime toggle, and there is no mail settings table
 * or admin endpoint.
 */
export interface MailConfig {
  provider: "smtp";
  fromAddress: string;
  fromName: string;
  /** Sender of `auth.*` emails; falls back to fromAddress/fromName. */
  authFromAddress?: string;
  authFromName?: string;
  replyTo?: string;
  sesConfigurationSet?: string;
  smtpHost: string;
  smtpTlsServername?: string;
  smtpPort: number;
  smtpUser?: string;
  smtpPass?: string;
  smtpSecure: boolean;
  smtpRequireTls: boolean;
}

function mailConfigFromEnv(): MailConfig {
  // Only the worker receives the mail env, so this is checked when mail is
  // built rather than at boot: the placeholder sender must never go out in
  // production (H52).
  if (config.isProd && !config.mailSenderConfigured) {
    throw new Error("Set MAIL_FROM_ADDRESS or MAIL_AUTH_FROM_ADDRESS in production");
  }
  return {
    provider: config.MAIL_PROVIDER,
    fromAddress: config.MAIL_FROM_ADDRESS,
    fromName: config.MAIL_FROM_NAME,
    authFromAddress: config.MAIL_AUTH_FROM_ADDRESS,
    authFromName: config.MAIL_AUTH_FROM_NAME,
    replyTo: config.MAIL_REPLY_TO,
    sesConfigurationSet: config.MAIL_SES_CONFIGURATION_SET,
    smtpHost: config.SMTP_HOST,
    smtpTlsServername: config.SMTP_TLS_SERVERNAME,
    smtpPort: config.SMTP_PORT,
    smtpUser: config.SMTP_USER,
    smtpPass: config.SMTP_PASS,
    smtpSecure: config.smtpSecure,
    smtpRequireTls: config.smtpRequireTls,
  };
}

/**
 * One-to-one transactional emails: account mail (`auth.*`) and the admission
 * decision with its confirmation link and reminders, a reject-and-return
 * (H14, H15) and a duplicate-application merge, removal or choice link (H13). They leave from their own
 * sender so Gmail and others never learn them alongside the bulk notices
 * (announcements, event reminders) that go out from the notifications sender
 * and land in the Promotions tab.
 */
const TRANSACTIONAL_TEMPLATES =
  /^(auth\.|application\.(decision(\.|$)|confirmation|returned$|duplicate(_removal|_choice)?$))/;

/** Address the admission decision leaves from, shown to applicants when they submit (H12, H14). */
export function decisionSenderAddress(mail: MailConfig = mailConfigFromEnv()): string {
  return senderFor(mail, "application.decision").address;
}

function senderFor(mail: MailConfig, template: string | undefined) {
  if (template && TRANSACTIONAL_TEMPLATES.test(template) && mail.authFromAddress) {
    return { address: mail.authFromAddress, name: mail.authFromName ?? mail.fromName };
  }
  return { address: mail.fromAddress, name: mail.fromName };
}

/**
 * Sends one free-form notice to an address, straight through the relay and
 * from the notifications sender, so organizers can check delivery and
 * rendering. Not queued: the caller sees the relay's answer.
 */
export async function sendNoticeEmail(
  to: string,
  notice: { subject: string; body: string; language?: string },
  mail: MailConfig = mailConfigFromEnv(),
): Promise<void> {
  const language = normalizeLanguage(notice.language);
  const rendered = renderEmailTemplate(
    { template: "generic", subject: notice.subject, body: notice.body },
    language,
  );
  await sendViaSmtp(mail, {
    to,
    from: senderFor(mail, undefined),
    subject: rendered.subject,
    html: rendered.html,
    text: `${rendered.text}\n\n${renderEmailFooter(language)}`,
  });
}

/**
 * Dispatches one email outbox row (H52). Resolves the recipient's language
 * from `users.language` (never trusts payload.vars for that), renders the
 * template, and hands it to the configured SMTP relay.
 */
export async function sendEmail(
  db: Queryable,
  userId: number,
  payload: EmailPayload,
  mail: MailConfig = mailConfigFromEnv(),
): Promise<void> {
  const { rows } = await db.query(
    `SELECT email, language FROM users
      WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL`,
    [userId],
  );
  const user = rows[0] as { email: string; language: string } | undefined;
  if (!user) throw new Error("sendEmail: recipient is no longer available");

  // payload.recipient / payload.language override the user row (H1/H6/H10
  // flows that mail an address or language not yet on the user record).
  const to = payload.recipient ?? user.email;
  const language = normalizeLanguage(payload.language ?? user.language);
  const reminder =
    payload.template === "event.reminder"
      ? await prepareEventReminder(db, userId, language, payload)
      : null;
  const rendered = renderEmailTemplate(reminder?.payload ?? payload, language);
  const message: MailMessage = {
    to,
    from: senderFor(mail, payload.template),
    ...(reminder ? { attachments: [reminder.attachment] } : {}),
    subject: rendered.subject,
    html: rendered.html,
    text: `${rendered.text}\n\n${renderEmailFooter(language)}`,
  };

  return sendViaSmtp(mail, message);
}
