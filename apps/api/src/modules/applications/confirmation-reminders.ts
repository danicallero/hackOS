import { config } from "../../config.js";
import { withTransaction } from "../../db/pool.js";
import { isScopedEditionClosed } from "../../lib/edition.js";
import { translateEmail } from "../../lib/i18n.js";
import { getEventName, getEventTimezone } from "../event/service.js";
import { normalizeLanguage } from "../notifications/templates.js";
import { formatConfirmationDeadline } from "./decision-delivery.js";

/**
 * Spot-confirmation reminders (H15). An accepted applicant who has not
 * confirmed gets up to three emails, each when the time left reaches a
 * threshold: half the confirmation window, 48 hours, and 24 hours (the last
 * chance). Thresholds that do not fit a short window are dropped: one at or
 * above half the window, or within 12 hours of the previous one, would arrive
 * right after the decision or the reminder before it.
 *
 * Only rows owed a reminder count towards the batch limit.
 * If the sweep falls behind (worker down), only the latest threshold reached
 * is mailed. Rows are claimed FOR UPDATE SKIP LOCKED and the level advances
 * in the transaction that queues the email, so overlapping ticks never
 * double-send.
 */

const TWO_DAYS_HOURS = 48;
const LAST_CHANCE_HOURS = 24;
const MIN_GAP_HOURS = 12;
const BATCH_SIZE = 200;

/** Hours-before-deadline thresholds for a window, in the order they are reached. */
export function reminderThresholds(windowHours: number): number[] {
  const half = windowHours / 2;
  const kept = [half];
  for (const t of [TWO_DAYS_HOURS, LAST_CHANCE_HOURS]) {
    if (t <= (kept.at(-1) as number) - MIN_GAP_HOURS) kept.push(t);
  }
  return kept;
}

interface Candidate {
  id: number;
  user_id: number;
  application_id: number;
  application_name: string;
  window_hours: number;
  decision_sent_at: Date;
  expires_at: Date;
  level: number;
  basis: Date | null;
  token: string | null;
  email: string;
  name: string | null;
  language: string;
}

type Progress = Pick<
  Candidate,
  "window_hours" | "decision_sent_at" | "expires_at" | "level" | "basis"
>;

/** Thresholds reached now, and how many of them were already mailed for this offer. */
function reminderProgress(row: Progress) {
  const thresholds = reminderThresholds(row.window_hours);
  const hoursLeft = (row.expires_at.getTime() - Date.now()) / 3_600_000;
  const reached = thresholds.filter((t) => hoursLeft <= t).length;
  const alreadySent =
    row.basis && row.basis.getTime() === row.decision_sent_at.getTime() ? row.level : 0;
  return { thresholds, reached, alreadySent };
}

const OPEN_OFFERS = `
         FROM application_responses r
         JOIN applications a ON a.id = r.application_id
         JOIN users u ON u.id = r.user_id`;

const OPEN_OFFERS_WHERE = `
        WHERE r.status = 'accepted'
          AND a.event_key = current_edition()
          AND r.decision_sent_at IS NOT NULL
          AND r.decision_sent_at + make_interval(hours => a.confirmation_window_hours) > now()
          -- Nothing is due before half the window has passed.
          AND r.decision_sent_at + make_interval(hours => a.confirmation_window_hours) / 2 <= now()
          AND u.account_state = 'active' AND u.anonymized_at IS NULL
          AND NOT u.is_test_account`;

const OFFER_PROGRESS = `r.id, a.confirmation_window_hours AS window_hours, r.decision_sent_at,
              r.decision_sent_at + make_interval(hours => a.confirmation_window_hours) AS expires_at,
              r.confirmation_reminder_level AS level, r.confirmation_reminder_basis AS basis`;

export async function sendDueConfirmationReminders(): Promise<{ sent: number }> {
  return withTransaction(async (client) => {
    if (await isScopedEditionClosed(client)) return { sent: 0 };
    const { rows: open } = await client.query<Progress & { id: string }>(
      `SELECT ${OFFER_PROGRESS} ${OPEN_OFFERS} ${OPEN_OFFERS_WHERE} ORDER BY r.id`,
    );
    const dueIds = open
      .filter((row) => {
        const { reached, alreadySent } = reminderProgress(row);
        return reached > alreadySent;
      })
      .map((row) => row.id);
    if (dueIds.length === 0) return { sent: 0 };
    const { rows } = await client.query<Candidate>(
      `SELECT ${OFFER_PROGRESS}, r.user_id, r.application_id, a.name AS application_name,
              t.token, u.email, u.name, u.language
         ${OPEN_OFFERS}
         LEFT JOIN email_verification_tokens t
           ON t.id = r.confirmation_token_id AND t.type = 'spot_confirmation'
          AND t.used_at IS NULL AND t.expires_at > now()
         ${OPEN_OFFERS_WHERE} AND r.id = ANY($1)
        ORDER BY r.id
        LIMIT $2
          FOR UPDATE OF r SKIP LOCKED`,
      [dueIds, BATCH_SIZE],
    );
    if (rows.length === 0) return { sent: 0 };
    const eventName = await getEventName(client);
    const timeZone = await getEventTimezone(client);
    const reminders: Array<{
      userId: number;
      responseId: number;
      level: number;
      basis: Date;
      payload: unknown;
    }> = [];
    for (const row of rows) {
      const { thresholds, reached, alreadySent } = reminderProgress(row);
      if (reached <= alreadySent) continue;

      const language = normalizeLanguage(row.language);
      // The last-chance copy promises under 24 hours left.
      const lastChance = (thresholds[reached - 1] as number) <= LAST_CHANCE_HOURS;
      const deadline = formatConfirmationDeadline(row.expires_at, language, timeZone);
      // Without a live token the links open the response page.
      const links = row.token
        ? {
            confirmUrl: `${config.WEB_URL}/applications/confirm#token=${row.token}`,
            declineUrl: `${config.WEB_URL}/applications/decline#token=${row.token}`,
          }
        : {
            confirmUrl: `${config.WEB_URL}/my-applications/${row.application_id}`,
            declineUrl: `${config.WEB_URL}/my-applications/${row.application_id}`,
          };
      reminders.push({
        userId: row.user_id,
        responseId: row.id,
        level: reached,
        basis: row.decision_sent_at,
        payload: {
          template: lastChance
            ? "application.confirmationLastChance"
            : "application.confirmationReminder",
          recipient: row.email,
          language: row.language,
          vars: {
            name: row.name ?? "",
            applicationName: row.application_name,
            eventName,
            confirmationDetails: translateEmail(
              "mail.application.decision.confirmationDetails",
              language,
              {
                ...links,
                deadlineNotice: translateEmail(
                  "mail.application.decision.confirmationDeadline",
                  language,
                  { deadline },
                ),
              },
            ),
          },
        },
      });
    }
    if (reminders.length === 0) return { sent: 0 };
    await client.query(
      `INSERT INTO notification_outbox (user_id, category, channel, payload)
       SELECT user_id, 'application', 'email', payload
         FROM jsonb_to_recordset($1::jsonb) AS entry(user_id int, payload jsonb)`,
      [JSON.stringify(reminders.map((item) => ({ user_id: item.userId, payload: item.payload })))],
    );
    await client.query(
      `UPDATE application_responses r
          SET confirmation_reminder_level = entry.level,
              confirmation_reminder_basis = entry.basis
         FROM jsonb_to_recordset($1::jsonb) AS entry(id bigint, level int, basis timestamptz)
        WHERE r.id = entry.id`,
      [
        JSON.stringify(
          reminders.map((item) => ({ id: item.responseId, level: item.level, basis: item.basis })),
        ),
      ],
    );
    return { sent: reminders.length };
  });
}
