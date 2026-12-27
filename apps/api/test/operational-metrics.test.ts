import { beforeEach, describe, expect, it } from "vitest";
import { pool } from "../src/db/pool.js";
import { refreshOperationalMetrics } from "../src/lib/operational-metrics.js";
import { register } from "../src/runtime/metrics.js";
import { truncateAll } from "./helpers.js";

async function gaugeValue(name: string, labels = ""): Promise<number | undefined> {
  const line = (await register.metrics())
    .split("\n")
    .find((entry) => entry.startsWith(`${name}${labels} `));
  return line ? Number(line.split(" ")[1]) : undefined;
}

describe("operational metrics (#544)", () => {
  beforeEach(truncateAll);

  it("publishes Postgres settings in bytes and zero-fills the outbox", async () => {
    await refreshOperationalMetrics();

    const { rows } = await pool.query<{ name: string; setting: string; unit: string | null }>(
      `SELECT name, setting, unit FROM pg_settings WHERE name IN ('max_connections', 'shared_buffers')`,
    );
    const maxConnections = rows.find((row) => row.name === "max_connections");
    const sharedBuffers = rows.find((row) => row.name === "shared_buffers");
    expect(await gaugeValue("hackos_postgres_max_connections")).toBe(
      Number(maxConnections?.setting),
    );
    expect(sharedBuffers?.unit).toBe("8kB");
    expect(await gaugeValue("hackos_postgres_shared_buffers_bytes")).toBe(
      Number(sharedBuffers?.setting) * 8 * 1024,
    );
    expect(await gaugeValue("hackos_postgres_effective_cache_size_bytes")).toBeGreaterThan(0);
    expect(await register.metrics()).toMatch(/hackos_postgres_database_size_bytes\{database="/);
    expect(
      await gaugeValue("hackos_notification_outbox_rows", '{channel="email",status="queued"}'),
    ).toBe(0);
    expect(
      await gaugeValue("hackos_operational_collection_success", '{dependency="postgres"}'),
    ).toBe(1);
  });
});
