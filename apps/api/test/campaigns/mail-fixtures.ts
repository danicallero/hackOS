import nodemailer from "nodemailer";
import { beforeEach, vi } from "vitest";
import { pool } from "../../src/db/pool.js";
import type { MailMessage } from "../../src/modules/notifications/channels/email-types.js";

type SentMail = Omit<MailMessage, "from"> & { from: string; headers: Record<string, string> };

/** Takes the place of the relay: nothing leaves the process. `fail` breaks the next send. */
export function fakeRelay() {
  const sent: SentMail[] = [];
  const failures: Error[] = [];
  const sendMail = async (message: SentMail) => {
    const failure = failures.pop();
    if (failure) throw failure;
    sent.push(message);
  };
  beforeEach(() => {
    sent.length = 0;
    failures.length = 0;
    vi.spyOn(nodemailer, "createTransport").mockReturnValue({ sendMail, close() {} } as never);
  });
  return { sent, fail: (message: string) => failures.push(new Error(message)) };
}

export async function dispatch() {
  const { drainOutboxOnce } = await import("../../src/modules/notifications/dispatcher.js");
  return { ...(await drainOutboxOnce()) };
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
