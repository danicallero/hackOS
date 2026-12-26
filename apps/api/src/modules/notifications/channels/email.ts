import { config } from "../../../config.js";
import type { Queryable } from "../../../db/pool.js";
import { prepareEventReminder } from "../reminder-email.js";
import type { EmailPayload } from "../templates.js";
import { normalizeLanguage, renderEmailFooter, renderEmailTemplate } from "../templates.js";
import { sendViaSmtp } from "./email-adapters/smtp.js";
import type { MailConfig, MailMessage } from "./email-types.js";

function mailConfigFromEnv(): MailConfig {
  // H52: only the worker receives the mail env, so this is checked when mail is built, not at boot.
  // The placeholder sender must never go out in production.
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
    reportsResults: Boolean(config.MAIL_SES_CONFIGURATION_SET && config.MAIL_SES_EVENTS_TOPIC_ARN),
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
 * Account mail, decisions (H14, H15) and duplicate-application choices (H13) leave from their own
 * sender so Gmail and others never learn them alongside bulk notices and file them as Promotions.
 */
const TRANSACTIONAL_TEMPLATES =
  /^(auth\.|application\.(decision(\.|$)|confirmation|returned$|duplicate(_removal|_choice)?$))/;

/** H12, H14: shown to applicants when they submit. */
export function decisionSenderAddress(mail: MailConfig = mailConfigFromEnv()): string {
  return senderFor(mail, "application.decision").address;
}

function senderFor(mail: MailConfig, template: string | undefined) {
  if (template && TRANSACTIONAL_TEMPLATES.test(template) && mail.authFromAddress) {
    return { address: mail.authFromAddress, name: mail.authFromName ?? mail.fromName };
  }
  return { address: mail.fromAddress, name: mail.fromName };
}

/** Not queued, so organizers see the relay's answer when checking delivery. */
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
 * For mail made outside the template catalog; `html` and `text` already have the footer. Returns the
 * id of the message in what the mail service reports later, or null when it reports nothing.
 */
export async function sendRenderedEmail(
  message: Omit<MailMessage, "from">,
  template: string | undefined,
  mail: MailConfig = mailConfigFromEnv(),
): Promise<string | null> {
  return sendViaSmtp(mail, { ...message, from: senderFor(mail, template) });
}

/** H52: the language always comes from users.language, never payload.vars. */
export async function prepareEmail(
  db: Queryable,
  userId: number,
  payload: EmailPayload,
  mail: MailConfig = mailConfigFromEnv(),
): Promise<() => Promise<void>> {
  const { rows } = await db.query(
    `SELECT email, language FROM users
      WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL`,
    [userId],
  );
  const user = rows[0] as { email: string; language: string } | undefined;
  if (!user) throw new Error("prepareEmail: recipient is no longer available");

  // H1/H6/H10: these flows mail an address or language not yet on the user record.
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

  return async () => {
    await sendViaSmtp(mail, message);
  };
}
