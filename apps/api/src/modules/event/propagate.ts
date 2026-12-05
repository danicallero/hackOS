import { getRequestContext, runWithRequestContext } from "../../lib/request-context.js";
import { requestLiveActivitySync } from "../live-activities/kick.js";
import {
  bumpAllAppleWalletUpdateTags,
  listActiveWalletPassIds,
} from "../logistics/wallet-passes.js";
import { enqueueWalletSync } from "../logistics/wallet-sync.js";

/**
 * Post-commit effects of a change to the current edition's event_config row
 * (H19, H22, H28, H45). `before` and `after` are the row as read in the
 * writing transaction.
 */
export async function propagateEventConfigChange(
  beforeRow: object,
  afterRow: object,
): Promise<void> {
  const before = beforeRow as Record<string, unknown>;
  const after = afterRow as Record<string, unknown>;
  if (JSON.stringify(before) === JSON.stringify(after)) return;
  // Scoped to the current edition even when the request views another one.
  await runWithRequestContext({ ...getRequestContext(), edition: undefined }, async () => {
    // Apple passes render from event_config on every fetch; Google event
    // tickets inherit from one EventTicketClass.
    const applePassIds = await bumpAllAppleWalletUpdateTags();
    const activePassIds = await listActiveWalletPassIds();
    await enqueueWalletSync([...new Set([...applePassIds, ...activePassIds])], "refresh");
  });
  // #966: deadline and accreditation Live Activities are timed from these,
  // and alerts format times in the event timezone.
  const liveActivityTiming = [
    "event_starts_at",
    "hacking_starts_at",
    "hacking_ends_at",
    "timezone",
  ] as const;
  if (liveActivityTiming.some((key) => String(before[key]) !== String(after[key]))) {
    await requestLiveActivitySync();
  }
}
