import { LANGS } from "@hackos/shared/locale";
import nodemailer from "nodemailer";
import { beforeEach, expect, vi } from "vitest";
import { pool } from "../../src/db/pool.js";
import { valkey } from "../../src/lib/valkey.js";
import type { MailMessage } from "../../src/modules/notifications/channels/email-types.js";
import {
  renderEmailTemplate,
  renderPushTemplate,
} from "../../src/modules/notifications/templates.js";

type SentMail = Omit<MailMessage, "from"> & { from: string; headers: Record<string, string> };
type Outgoing = SentMail & { onHandover?: () => void };

/** What the relay answers to the message in that position of `sent`, in the form of Amazon SES. */
export const sesIdOf = (position: number) => `0107019b-${position}-000000`;

/**
 * Takes the place of the relay: nothing leaves the process. `fail` breaks the next send, `drop`
 * makes the relay take the message and never answer, and `hold` runs while it has it.
 */
export function fakeRelay() {
  const sent: SentMail[] = [];
  const failures: { error: Error; isTaken: boolean }[] = [];
  let whileSending: (() => Promise<unknown>) | null = null;
  const sendMail = async ({ onHandover, ...message }: Outgoing) => {
    const work = whileSending;
    whileSending = null;
    await work?.();
    const failure = failures.pop();
    if (!failure || failure.isTaken) onHandover?.();
    if (failure) throw failure.error;
    sent.push(message);
    return { response: `250 Ok ${sesIdOf(sent.length - 1)}` };
  };
  beforeEach(() => {
    sent.length = 0;
    failures.length = 0;
    whileSending = null;
    vi.spyOn(nodemailer, "createTransport").mockReturnValue({
      ...{ sendMail, close() {}, use() {} },
    } as never);
  });
  return {
    sent,
    fail: (message: string, details = {}) =>
      failures.push({ error: Object.assign(new Error(message), details), isTaken: false }),
    drop: () => failures.push({ error: new Error("Connection closed"), isTaken: true }),
    hold: (work: () => Promise<unknown>) => {
      whileSending = work;
    },
  };
}

export async function dispatch() {
  const { drainOutboxOnce } = await import("../../src/modules/notifications/dispatcher.js");
  return { ...(await drainOutboxOnce()) };
}

/** One turn of the campaign lane, with its pace starting from zero. */
export async function dispatchCampaign(signal?: AbortSignal) {
  await valkey.del("ratelimit:campaign-email-pace:relay");
  const { drainPromotionalOnce } = await import("../../src/modules/notifications/dispatcher.js");
  return { ...(await drainPromotionalOnce(signal)) };
}

/** One turn of the lane of the tests. */
export async function dispatchTests() {
  const { drainEmailTestsOnce } = await import("../../src/modules/notifications/dispatcher.js");
  return { ...(await drainEmailTestsOnce()) };
}

export async function outbox() {
  const { rows } = await pool.query(
    `SELECT user_id, category, channel, status, attempts, last_error, payload
       FROM notification_outbox ORDER BY id`,
  );
  return rows;
}

export const makeMailDue = () =>
  pool.query("UPDATE notification_outbox SET next_attempt_at = now() WHERE status = 'queued'");

/** A notice about a delivery called "Launch" has its own text in each language, with no gaps. */
export function expectEveryLanguage(template: string, reasonCode?: string): void {
  const payload = { template, vars: { deliveryName: "Launch", reasonCode } };
  const subjects = LANGS.map((language) => {
    const { subject, text } = renderEmailTemplate(payload, language);
    expect(subject).toContain("Launch");
    expect(`${subject}${text}`).not.toMatch(/\{\{|apiError|undefined/);
    expect(text).toBe(text.trim());
    const { title, body } = renderPushTemplate(payload, language);
    expect(title).toContain("Launch");
    expect(`${title}${body}`).not.toMatch(/\{\{|apiError|undefined/);
    expect(body).toBe(body.trim());
    expect(body).not.toBe("");
    return subject;
  });
  expect(new Set(subjects).size).toBe(LANGS.length);
}
