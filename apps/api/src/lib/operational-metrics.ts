import { readFile } from "node:fs/promises";
import { PROMOTIONAL_CATEGORY } from "@hackos/shared/notification-channels";
import { pool } from "../db/pool.js";
import {
  containerMemoryCurrentBytes,
  containerMemoryLimitBytes,
  containerMemoryUnlimited,
  notificationOutboxOldestQueuedSeconds,
  notificationOutboxOverdueSeconds,
  notificationOutboxRows,
  operationalCollectionSuccess,
  postgresConnections,
  postgresDatabaseSizeBytes,
  postgresEffectiveCacheSizeBytes,
  postgresMaxConnections,
  postgresSharedBuffersBytes,
  queueJobs,
  valkeyConnected,
  valkeyConnectedClients,
  valkeyEvictedKeysTotal,
  valkeyKeyspaceHitsTotal,
  valkeyKeyspaceMissesTotal,
  valkeyMaxmemoryBytes,
  valkeyUsedMemoryBytes,
} from "../runtime/metrics.js";
import { refreshServiceMemory } from "./container-memory.js";
import { getQueue, registeredQueueNames } from "./queues.js";
import { assertStorageReachable } from "./storage.js";
import { valkey } from "./valkey.js";

function infoValue(info: string, key: string): number | null {
  const line = info.split("\n").find((candidate) => candidate.startsWith(`${key}:`));
  if (!line) return null;
  const value = Number(line.slice(key.length + 1).trim());
  return Number.isFinite(value) ? value : null;
}

const PG_UNIT_BYTES: Record<string, number> = {
  "8kb": 8 * 1024,
  kb: 1024,
  mb: 1024 ** 2,
  gb: 1024 ** 3,
};

function pgMemoryBytes(setting: string, unit: string | null): number {
  const value = Number(setting);
  if (!Number.isFinite(value)) return 0;
  return value * (PG_UNIT_BYTES[(unit ?? "").toLowerCase()] ?? 1);
}

type OutboxRow = {
  channel: string;
  status: string;
  count: string;
  oldest_queued_seconds: number | null;
  overdue_seconds: number | null;
};

function applyOutboxMetrics(rows: OutboxRow[]): void {
  notificationOutboxRows.reset();
  notificationOutboxOldestQueuedSeconds.reset();
  notificationOutboxOverdueSeconds.reset();
  for (const channel of ["email", "push", "in_app"]) {
    for (const status of ["queued", "sent", "failed", "superseded"]) {
      notificationOutboxRows.set({ channel, status }, 0);
    }
    notificationOutboxOldestQueuedSeconds.set({ channel }, 0);
    notificationOutboxOverdueSeconds.set({ channel }, 0);
  }
  for (const row of rows) {
    notificationOutboxRows.set({ channel: row.channel, status: row.status }, Number(row.count));
    if (row.status === "queued" && row.oldest_queued_seconds !== null) {
      notificationOutboxOldestQueuedSeconds.set(
        { channel: row.channel },
        Math.max(0, Number(row.oldest_queued_seconds)),
      );
      notificationOutboxOverdueSeconds.set(
        { channel: row.channel },
        Math.max(0, Number(row.overdue_seconds ?? 0)),
      );
    }
  }
}

type PgSettingRow = { name: string; setting: string; unit: string | null };

const PG_SETTING_GAUGES: Record<string, (row: PgSettingRow) => void> = {
  max_connections: (row) => postgresMaxConnections.set(Number(row.setting)),
  shared_buffers: (row) => postgresSharedBuffersBytes.set(pgMemoryBytes(row.setting, row.unit)),
  effective_cache_size: (row) =>
    postgresEffectiveCacheSizeBytes.set(pgMemoryBytes(row.setting, row.unit)),
};

function applySettingMetrics(rows: PgSettingRow[]): void {
  for (const row of rows) PG_SETTING_GAUGES[row.name]?.(row);
}

/** Campaign email waits on purpose (#1420), so its age says nothing about a stuck dispatcher. */
const NOT_PACED = `category <> '${PROMOTIONAL_CATEGORY}'`;

async function refreshPostgresMetrics(): Promise<void> {
  const [outbox, connections, settings, database] = await Promise.all([
    pool.query<OutboxRow>(
      `SELECT channel, status, count(*)::text AS count,
              EXTRACT(EPOCH FROM (now() - min(created_at) FILTER (WHERE ${NOT_PACED})))
                AS oldest_queued_seconds,
              EXTRACT(EPOCH FROM (now() - min(next_attempt_at) FILTER (WHERE ${NOT_PACED})))
                AS overdue_seconds
         FROM notification_outbox
        GROUP BY channel, status`,
    ),
    pool.query<{ state: string | null; count: string }>(
      `SELECT COALESCE(state, 'unknown') AS state, count(*)::text AS count
         FROM pg_stat_activity
        WHERE datname = current_database()
        GROUP BY state`,
    ),
    pool.query<PgSettingRow>(
      `SELECT name, setting, unit
         FROM pg_settings
        WHERE name IN ('max_connections', 'shared_buffers', 'effective_cache_size')`,
    ),
    pool.query<{ database: string; size: string }>(
      `SELECT current_database() AS database,
              pg_database_size(current_database())::text AS size`,
    ),
  ]);

  applyOutboxMetrics(outbox.rows);
  postgresConnections.reset();
  postgresDatabaseSizeBytes.reset();
  for (const row of connections.rows) {
    postgresConnections.set({ state: row.state ?? "unknown" }, Number(row.count));
  }
  applySettingMetrics(settings.rows);
  const db = database.rows[0];
  if (db) postgresDatabaseSizeBytes.set({ database: db.database }, Number(db.size));
}

async function refreshValkeyMetrics(): Promise<void> {
  valkeyConnected.set(valkey.status === "ready" ? 1 : 0);
  if (valkey.status !== "ready") return;

  const info = await valkey.info("memory", "stats", "clients");
  const values: Array<[string, (value: number) => void]> = [
    ["used_memory", (value) => valkeyUsedMemoryBytes.set(value)],
    ["maxmemory", (value) => valkeyMaxmemoryBytes.set(value)],
    ["evicted_keys", (value) => valkeyEvictedKeysTotal.set(value)],
    ["keyspace_hits", (value) => valkeyKeyspaceHitsTotal.set(value)],
    ["keyspace_misses", (value) => valkeyKeyspaceMissesTotal.set(value)],
    ["connected_clients", (value) => valkeyConnectedClients.set(value)],
  ];
  for (const [key, set] of values) {
    const value = infoValue(info, key);
    if (value !== null) set(value);
  }
}

const QUEUE_STATES = ["waiting", "prioritized", "active", "delayed", "failed", "paused"] as const;
const QUEUE_COUNT_TIMEOUT_MS = 2_000;

async function refreshQueueMetrics(): Promise<void> {
  // BullMQ commands wait for a reconnect instead of failing (#535): never
  // start one while Valkey is down, and bound the wait if it drops meanwhile.
  if (valkey.status !== "ready") throw new Error("Valkey not ready");
  let timer: ReturnType<typeof setTimeout> | undefined;
  const counts = Promise.all(
    registeredQueueNames().map(async (name) => {
      const jobs = await getQueue(name).getJobCounts(...QUEUE_STATES);
      for (const state of QUEUE_STATES) queueJobs.set({ queue: name, state }, jobs[state] ?? 0);
    }),
  );
  try {
    await Promise.race([
      counts,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Queue counts timed out")),
          QUEUE_COUNT_TIMEOUT_MS,
        );
      }),
    ]);
  } catch (error) {
    queueJobs.reset();
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function readCgroupFile(path: string): Promise<string | null> {
  try {
    return (await readFile(path, "utf8")).trim();
  } catch {
    return null;
  }
}

async function refreshCgroupResource(resource: "memory" | "swap"): Promise<void> {
  const prefix = resource === "swap" ? "memory.swap" : "memory";
  const current = await readCgroupFile(`/sys/fs/cgroup/${prefix}.current`);
  const limit = await readCgroupFile(`/sys/fs/cgroup/${prefix}.max`);
  if (current && /^\d+$/.test(current)) {
    containerMemoryCurrentBytes.set({ resource }, Number(current));
  }
  if (limit === "max") {
    containerMemoryLimitBytes.set({ resource }, 0);
    containerMemoryUnlimited.set({ resource }, 1);
  } else if (limit && /^\d+$/.test(limit)) {
    containerMemoryLimitBytes.set({ resource }, Number(limit));
    containerMemoryUnlimited.set({ resource }, 0);
  }
}

async function refreshCgroupMetrics(): Promise<void> {
  for (const resource of ["memory", "swap"] as const) await refreshCgroupResource(resource);
}

/**
 * Refreshes gauges that cannot be observed from process-local state. This is
 * called by the scrape endpoint, not on a timer, so a worker/API replica does
 * not create a permanent polling query or retain stale DB connections.
 */
export async function refreshOperationalMetrics(): Promise<void> {
  const observe = async (dependency: string, refresh: () => Promise<void>) => {
    try {
      await refresh();
      operationalCollectionSuccess.set({ dependency }, 1);
    } catch {
      operationalCollectionSuccess.set({ dependency }, 0);
    }
  };
  await Promise.all([
    observe("postgres", refreshPostgresMetrics),
    observe("valkey", async () => {
      await refreshValkeyMetrics();
      if (valkey.status !== "ready") throw new Error("Valkey not ready");
    }),
    observe("bullmq", refreshQueueMetrics),
    observe("storage", () => assertStorageReachable()),
    refreshCgroupMetrics(),
    refreshServiceMemory("api"),
  ]);
}
