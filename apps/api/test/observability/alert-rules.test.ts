import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { useTestApp } from "../helpers.js";

const getApp = useTestApp();

const read = (path: string) =>
  readFileSync(new URL(`../../../../${path}`, import.meta.url), "utf8");
const rules = read("deploy/monitoring/hackos-alerts.rules.yml");

// #539, #1367: a renamed metric or heading must not silently disable an alert.
describe("alert rules", () => {
  it("only query metrics the API exports (or the backup script writes)", async () => {
    await getApp();
    const { register } = await import("../../src/runtime/metrics.js");
    const exported = new Set(register.getMetricsAsArray().map((metric) => metric.name));
    const backup = read("deploy/scripts/backup.sh");

    const queried = [...new Set(rules.match(/hackos_[a-z0-9_]+/g))];

    expect(queried.length).toBeGreaterThan(10);
    for (const name of queried) {
      expect(exported.has(name) || backup.includes(name), name).toBe(true);
    }
  });

  it("give every alert an owner and an existing runbook", () => {
    const runbooks = read("docs/operations/observability.md").toLowerCase();
    const alerts = [...rules.matchAll(/- alert: (\w+)/g)].map((match) => match[1] as string);

    expect(rules.match(/owner: hackos-operations/g)).toHaveLength(alerts.length);
    for (const alert of alerts) {
      expect(rules).toContain(`observability.md#${alert.toLowerCase()}"`);
      expect(runbooks).toContain(`### ${alert.toLowerCase()}\n`);
    }
  });

  it("keeps Valkey on noeviction in the deployed stack", () => {
    expect(read("deploy/docker-compose.yml")).toMatch(/--maxmemory-policy\n\s+- noeviction/);
  });
});
