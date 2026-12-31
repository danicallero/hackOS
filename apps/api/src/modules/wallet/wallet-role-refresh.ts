import { pool } from "../../db/pool.js";
import { getQueue, registerWorker } from "../../lib/queues.js";
import { bumpAppleWalletUpdateTags } from "./wallet-passes.js";
import { enqueueWalletSync } from "./wallet-sync-queue.js";

const QUEUE = "logistics.wallet-role-refresh";

/**
 * H8, H28: installed passes that show another role than their holder's current one. Compared on a
 * tick because a role changes in many places: assignments, rules, applications, companies, and the
 * name, order and visibility of the role itself.
 *
 * The role is written down after the sync is queued, so a crash in between repeats the push instead
 * of losing it.
 */
export async function refreshPassesWithOldRole(): Promise<number> {
  const { rows } = await pool.query<{ id: number; role_name: string }>(
    `SELECT p.id, COALESCE(shown.role_name, '') AS role_name
       FROM wallet_passes p
       JOIN users u ON u.id = p.user_id AND u.account_state = 'active'
       LEFT JOIN user_effective_role_name shown ON shown.user_id = p.user_id
      WHERE p.status <> 'voided' AND p.event_key = current_edition()
        AND p.role_name IS DISTINCT FROM COALESCE(shown.role_name, '')
      ORDER BY p.id`,
  );
  if (rows.length === 0) return 0;
  const passIds = rows.map((row) => row.id);
  await bumpAppleWalletUpdateTags(pool, passIds);
  await enqueueWalletSync(passIds, "refresh");
  await pool.query(
    `UPDATE wallet_passes p SET role_name = told.role_name
       FROM unnest($1::int[], $2::text[]) AS told(id, role_name)
      WHERE p.id = told.id`,
    [passIds, rows.map((row) => row.role_name)],
  );
  return passIds.length;
}

registerWorker(QUEUE, refreshPassesWithOldRole);

export async function scheduleWalletRoleRefresh(): Promise<void> {
  await getQueue(QUEUE).add(
    "tick",
    {},
    { repeat: { every: 15_000 }, jobId: QUEUE, removeOnComplete: true, removeOnFail: true },
  );
}
