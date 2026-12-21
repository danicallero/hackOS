import { getRequestContext, runWithRequestContext } from "../../lib/request-context.js";
import { requestLiveActivitySync } from "../live-activities/kick.js";
import {
  bumpAllAppleWalletUpdateTags,
  listActiveWalletPassIds,
} from "../logistics/wallet-passes.js";
import { enqueueWalletSync } from "../logistics/wallet-sync.js";

/** H19, H22, H28, H45: `before`/`after` are read in the writing transaction. */
export async function propagateEventConfigChange(
  beforeRow: object,
  afterRow: object,
): Promise<void> {
  const before = beforeRow as Record<string, unknown>;
  const after = afterRow as Record<string, unknown>;
  if (JSON.stringify(before) === JSON.stringify(after)) return;
  // The current edition even when the request views another.
  await runWithRequestContext({ ...getRequestContext(), edition: undefined }, async () => {
    // Apple renders from event_config per fetch; Google tickets inherit one class.
    const applePassIds = await bumpAllAppleWalletUpdateTags();
    const activePassIds = await listActiveWalletPassIds();
    await enqueueWalletSync([...new Set([...applePassIds, ...activePassIds])], "refresh");
  });
  // #966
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
