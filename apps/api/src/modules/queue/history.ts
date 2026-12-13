import type { Queryable } from "../../db/pool.js";
import { audit, auditMany } from "../../lib/audit.js";

/**
 * Every queue action writes exactly ONE queue_history row (plan/07
 * invariant 5), including no-transition actions like notify_enter (where
 * previous_status === new_status). Call this once per action, inside the
 * same transaction as the domain write.
 */
export async function writeQueueHistory(
  client: Queryable,
  params: {
    entryId: number;
    actorId: number | null;
    previousStatus: string;
    newStatus: string;
    action: string;
    reason?: string | null;
    metadata?: Record<string, unknown> | null;
    /** H53: false only when the caller writes a richer audit for this same action. */
    audit?: false;
  },
): Promise<void> {
  await client.query(
    `INSERT INTO queue_history
       (queue_entry_id, actor_id, previous_status, new_status, action, reason, metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      params.entryId,
      params.actorId,
      params.previousStatus,
      params.newStatus,
      params.action,
      params.reason ?? null,
      params.metadata ? JSON.stringify(params.metadata) : null,
    ],
  );
  if (params.audit !== false) {
    await audit(client, {
      actorId: params.actorId,
      entityType: "queue_entry",
      entityId: params.entryId,
      action: params.action,
      before: { status: params.previousStatus },
      after: { ...params.metadata, status: params.newStatus },
      reason: params.reason ?? undefined,
    });
  }
}

/** Write one history and audit record per transition in a bounded pair of inserts. */
export async function writeQueueHistories(
  client: Queryable,
  entries: readonly {
    entryId: number;
    actorId: number | null;
    previousStatus: string;
    newStatus: string;
    action: string;
    reason?: string | null;
    metadata?: Record<string, unknown> | null;
    audit?: false;
  }[],
): Promise<void> {
  if (entries.length === 0) return;
  await client.query(
    `INSERT INTO queue_history
       (queue_entry_id, actor_id, previous_status, new_status, action, reason, metadata)
     SELECT entry_id, actor_id, previous_status, new_status, action, reason, metadata::jsonb
       FROM unnest($1::int[], $2::int[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[])
         AS t(entry_id, actor_id, previous_status, new_status, action, reason, metadata)`,
    [
      entries.map((entry) => entry.entryId),
      entries.map((entry) => entry.actorId),
      entries.map((entry) => entry.previousStatus),
      entries.map((entry) => entry.newStatus),
      entries.map((entry) => entry.action),
      entries.map((entry) => entry.reason ?? null),
      entries.map((entry) => (entry.metadata ? JSON.stringify(entry.metadata) : null)),
    ],
  );
  await auditMany(
    client,
    entries
      .filter((entry) => entry.audit !== false)
      .map((entry) => ({
        actorId: entry.actorId,
        entityType: "queue_entry",
        entityId: entry.entryId,
        action: entry.action,
        before: { status: entry.previousStatus },
        after: { ...entry.metadata, status: entry.newStatus },
        reason: entry.reason ?? undefined,
      })),
  );
}
