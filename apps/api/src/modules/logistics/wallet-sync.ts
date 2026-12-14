import { pool } from "../../db/pool.js";
import { ServiceUnavailableError } from "../../lib/errors.js";
import { getQueue, registerWorker } from "../../lib/queues.js";
import { ApplePushUnregisteredError, sendApplePush } from "./apple-push.js";
import {
  expireGoogleObject,
  refreshGoogleEventTicketClass,
  refreshGooglePassObject,
} from "./google-wallet.js";
import type { GoogleObjectType, Purpose } from "./wallet-passes.js";
import { PASS_TYPE_IDENTIFIER } from "./wallet-passes.js";

/**
 * Notifies devices after a `wallet_passes` row is voided (H28: badge
 * rotation must push the update, not just wait for the next pull). Queued
 * rather than called inline — both APNs and the Google Wallet API are
 * external calls that shouldn't hold up the rotation request or its
 * transaction (plan/07 §2: heavy/external work belongs in a worker).
 * Follows the same ad hoc job-per-event pattern as `offline-meals.ts`
 * (`logistics.meal-scans`), not a repeat-poll like the notification outbox.
 */

const QUEUE_NAME = "logistics.wallet-sync";

export type SyncAction = "invalidate" | "refresh";

interface SyncJobData {
  passIds: number[];
  action?: SyncAction;
}

export async function enqueueWalletSync(
  passIds: number[],
  action: SyncAction = "invalidate",
): Promise<void> {
  if (passIds.length === 0) return;
  const uniquePassIds = [...new Set(passIds)].sort((a, b) => a - b);
  await getQueue(QUEUE_NAME).add(
    `sync:${action}:${uniquePassIds.join(",")}`,
    {
      passIds: uniquePassIds,
      action,
    } satisfies SyncJobData,
    {
      attempts: 5,
      backoff: { type: "exponential", delay: 5_000 },
      removeOnComplete: true,
      removeOnFail: { age: 24 * 60 * 60, count: 1_000 },
    },
  );
}

interface PassRow {
  id: number;
  user_id: number;
  serial_number: string;
  platform: "apple" | "google";
  purpose: Purpose;
  google_object_id: string | null;
  google_object_type: GoogleObjectType | null;
  status: string;
}

interface DeviceRow {
  pass_id: number;
  device_library_identifier: string;
  push_token: string;
}

interface UnregisteredDevice {
  passId: number;
  device: string;
}

const isLiveGoogleEventTicket = (pass: PassRow) =>
  pass.platform === "google" &&
  pass.purpose === "ticket" &&
  pass.status !== "voided" &&
  pass.google_object_type === "event_ticket";

async function refreshEventTicketClass(failures: unknown[]): Promise<void> {
  try {
    await refreshGoogleEventTicketClass();
  } catch (err) {
    if (!(err instanceof ServiceUnavailableError)) {
      failures.push(err);
      return;
    }
    console.warn("wallet: skipping Google class refresh,", err.message);
  }
}

// One query for every apple pass's devices instead of one per pass (N+1).
async function loadAppleDevices(passes: PassRow[]): Promise<Map<number, DeviceRow[]>> {
  const devicesByPassId = new Map<number, DeviceRow[]>();
  const applePassIds = passes.filter((pass) => pass.platform === "apple").map((pass) => pass.id);
  if (applePassIds.length === 0) return devicesByPassId;
  const { rows } = await pool.query(
    `SELECT pass_id, device_library_identifier, push_token
       FROM wallet_pass_devices WHERE pass_id = ANY($1)
       ORDER BY pass_id, device_library_identifier`,
    [applePassIds],
  );
  for (const device of rows as DeviceRow[]) {
    const list = devicesByPassId.get(device.pass_id) ?? [];
    list.push(device);
    devicesByPassId.set(device.pass_id, list);
  }
  return devicesByPassId;
}

async function pushApplePass(
  pass: PassRow,
  devices: DeviceRow[],
  failures: unknown[],
  unregistered: UnregisteredDevice[],
): Promise<void> {
  for (const device of devices) {
    try {
      await sendApplePush(device.push_token, PASS_TYPE_IDENTIFIER);
    } catch (err) {
      if (err instanceof ApplePushUnregisteredError)
        unregistered.push({ passId: pass.id, device: device.device_library_identifier });
      else failures.push(err);
    }
  }
}

async function syncGooglePass(
  pass: PassRow,
  action: SyncAction,
  failures: unknown[],
): Promise<void> {
  const refresh = action === "refresh" && pass.status !== "voided";
  const invalidate = action === "invalidate" && pass.google_object_id;
  if (!refresh && !invalidate) return;
  try {
    if (refresh) await refreshGooglePassObject(pass);
    else
      await expireGoogleObject(
        pass.google_object_id as string,
        pass.google_object_type ?? "generic",
      );
  } catch (err) {
    // Google was configured when the pass was issued but no longer is —
    // retrying won't help until redeploy, so log and move on instead of
    // spinning BullMQ's retry budget on every future rotation. Only the
    // invalidate path tolerates it; a refresh failure is retried.
    if (!refresh && err instanceof ServiceUnavailableError)
      console.warn("wallet: skipping Google sync,", err.message);
    else failures.push(err);
  }
}

async function deleteUnregisteredDevices(unregistered: UnregisteredDevice[]): Promise<void> {
  if (unregistered.length === 0) return;
  await pool.query(
    `DELETE FROM wallet_pass_devices d
      USING unnest($1::int[], $2::text[]) AS u(pass_id, device)
      WHERE d.pass_id = u.pass_id AND d.device_library_identifier = u.device`,
    [unregistered.map((u) => u.passId), unregistered.map((u) => u.device)],
  );
}

// H28: finish the fan-out before failing so one provider/device cannot
// block the others. BullMQ retries transient failures with backoff.
function throwCollectedFailures(failures: unknown[]): void {
  if (failures.length === 1) throw failures[0];
  if (failures.length > 1) throw new AggregateError(failures, "Wallet sync failed");
}

export async function processWalletSync(job: { data: SyncJobData }): Promise<void> {
  const action = job.data.action ?? "invalidate";
  const { rows } = await pool.query(
    `SELECT id, user_id, serial_number, platform, purpose, google_object_id, google_object_type, status
       FROM wallet_passes WHERE id = ANY($1)`,
    [job.data.passIds],
  );
  const passes = rows as PassRow[];
  const failures: unknown[] = [];

  if (action === "refresh" && passes.some(isLiveGoogleEventTicket))
    await refreshEventTicketClass(failures);

  const devicesByPassId = await loadAppleDevices(passes);
  const unregistered: UnregisteredDevice[] = [];
  for (const pass of passes) {
    if (pass.platform === "apple")
      await pushApplePass(pass, devicesByPassId.get(pass.id) ?? [], failures, unregistered);
    else if (pass.platform === "google") await syncGooglePass(pass, action, failures);
  }
  await deleteUnregisteredDevices(unregistered);
  throwCollectedFailures(failures);
}

registerWorker(QUEUE_NAME, processWalletSync);
