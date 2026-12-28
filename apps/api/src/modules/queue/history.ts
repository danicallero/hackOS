import type { AuditActionOf } from "@hackos/shared/audit-events";
import type { Queryable } from "../../db/pool.js";
import { audit, auditMany } from "../../lib/audit.js";

/** H53: nudges, and moves of a whole queue, which has one entry of its own. */
const HISTORY_ONLY = [
  "notify_enter",
  "remind_waiting_room",
  "queue_clear",
  "queue_redraw",
] as const;
type AuditedAction = AuditActionOf<"queue_entry">;
type QueueAction = AuditedAction | (typeof HISTORY_ONLY)[number];

const isAudited = (action: QueueAction): action is AuditedAction =>
  !(HISTORY_ONLY as readonly string[]).includes(action);

/** H53: without an actor the queue moved by itself, also inside somebody's request. */
const executor = (actorId: number | null) =>
  actorId === null ? { actorId, actorKind: "system" as const } : { actorId };

/**
 * docs/product/rules.md invariant 5: exactly one queue_history row per action, including no-transition
 * ones, in the same transaction as the domain write.
 */
export async function writeQueueHistory(
  client: Queryable,
  params: {
    entryId: number;
    actorId: number | null;
    previousStatus: string;
    newStatus: string;
    action: QueueAction;
    reason?: string | null;
    metadata?: Record<string, unknown> | null;
    /** H53: false only when the caller writes a richer audit for this same change. */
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
  if (params.audit !== false && isAudited(params.action)) {
    await audit(client, {
      ...executor(params.actorId),
      entityType: "queue_entry",
      entityId: params.entryId,
      action: params.action,
      before: { status: params.previousStatus },
      after: { ...params.metadata, status: params.newStatus },
      reason: params.reason ?? undefined,
    });
  }
}

export async function writeQueueHistories(
  client: Queryable,
  entries: readonly {
    entryId: number;
    actorId: number | null;
    previousStatus: string;
    newStatus: string;
    action: QueueAction;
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
    entries.flatMap(({ action, ...entry }) =>
      entry.audit === false || !isAudited(action)
        ? []
        : [
            {
              ...executor(entry.actorId),
              entityType: "queue_entry" as const,
              entityId: entry.entryId,
              action,
              before: { status: entry.previousStatus },
              after: { ...entry.metadata, status: entry.newStatus },
              reason: entry.reason ?? undefined,
            },
          ],
    ),
  );
}
