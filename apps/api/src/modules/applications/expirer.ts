import { config } from "../../config.js";
import { purgeExpiredIdempotencyKeys } from "../../lib/idempotency.js";
import { getQueue, registerWorker } from "../../lib/queues.js";
import { purgeExpiredWalletAccessTokens } from "../wallet/wallet-access.js";
import { sendDueConfirmationReminders } from "./confirmation-reminders.js";
import { resumeDuplicateRemovals } from "./duplicates.js";
import { expireDueConfirmations } from "./service.js";

/**
 * Spot-confirmation expirer (docs/product/rules.md §5.2, H15).
 *
 * The same sweep mails the H15 confirmation reminders, resumes duplicate-account removals (H13, H54),
 * drops long-expired scoped wallet tokens (issue #369), which the confirm governed by this window
 * mints, and purges expired `idempotency_keys` (issue #994).
 */

const QUEUE_NAME = "applications-expirer";

registerWorker(QUEUE_NAME, async () => {
  await expireDueConfirmations();
  await sendDueConfirmationReminders();
  await resumeDuplicateRemovals();
  await purgeExpiredWalletAccessTokens();
  await purgeExpiredIdempotencyKeys();
});

/** Not scheduled in tests, which call expireDueConfirmations() directly. */
export async function scheduleExpirer(): Promise<void> {
  if (config.isTest) return;
  await getQueue(QUEUE_NAME).add(
    QUEUE_NAME,
    {},
    { repeat: { every: 60_000 }, jobId: QUEUE_NAME, removeOnComplete: true, removeOnFail: true },
  );
}
