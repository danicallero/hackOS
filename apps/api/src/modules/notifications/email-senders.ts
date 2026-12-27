import type { EmailPayload } from "./templates.js";

/** `isLast`: the row is not tried again if this attempt fails. */
type EmailSender = (
  userId: number,
  payload: EmailPayload,
  attempt: { isLast: boolean },
) => Promise<void>;

/** The outbox category of what somebody tries out before sending it, which has its own lane. */
export const EMAIL_TEST_CATEGORY = "campaign.test";

const senders = new Map<string, EmailSender>();

/**
 * For mail whose content belongs to another module, which `email.json` cannot hold. That module
 * registers it at import time, like a worker, because notifications sits below it. The sender runs
 * with no transaction open and throws the errors of `errors.ts` to end the row (H52).
 */
export function registerEmailSender(template: string, send: EmailSender): void {
  if (senders.has(template)) throw new Error(`Email sender already registered for "${template}"`);
  senders.set(template, send);
}

export const emailSenderFor = (template = ""): EmailSender | undefined => senders.get(template);
