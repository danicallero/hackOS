// #560: exercise one full scanner rate-limit window using the event-day fixture.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import pg from "pg";

const [apiPort, fixturePath, devicesPerStaffArg = "1", replayCountArg = "18"] =
  process.argv.slice(2);
const devicesPerStaff = Number(devicesPerStaffArg);
const replayCount = Number(replayCountArg);
assert(
  /^\d+$/.test(apiPort) && Number(apiPort) > 0 && Number(apiPort) <= 65535,
  "API port required",
);
assert(fixturePath, "Fixture path required");
assert(
  Number.isSafeInteger(replayCount) && replayCount > 0 && replayCount <= 100,
  "Replay size must fit one meal batch (1–100)",
);
assert(Number.isSafeInteger(devicesPerStaff) && devicesPerStaff > 0, "Invalid devices per staff");
const fixture = JSON.parse(await readFile(fixturePath, "utf8"));
const database = new URL(process.env.DATABASE_URL);
assert.equal(database.protocol, "postgres:");
assert.equal(database.hostname, "127.0.0.1");
assert.equal(database.pathname, "/hackos_event_day_qualification");
assert.equal(database.search, "");
assert.equal(database.host, fixture.database.host);
assert.equal(fixture.schemaVersion, 1);

const snapshots = [0, 15, 30, 45];
const reconnectAt = 51;
const live = [1, 16, 31, 46];
const visitsPerDevice = live.length + replayCount;
const runId = randomUUID();
const samples = [];
const deviceCount = fixture.operators.length * devicesPerStaff;
const assigned = fixture.participants.filter((person) => person.badgeId);
const unassigned = fixture.participants.filter((person) => !person.badgeId);
assert(
  deviceCount > 0 &&
    assigned.length >= visitsPerDevice * deviceCount &&
    unassigned.length >= live.length * deviceCount,
  `Fixture needs ${visitsPerDevice} accredited and ${live.length} unaccredited people per device`,
);

async function get(path, options = {}) {
  return fetch(`http://127.0.0.1:${Number(apiPort)}${path}`, {
    ...options,
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
}

async function rateMetrics() {
  const response = await get("/metrics");
  assert(response.ok, "Metrics scrape failed");
  const values = Object.fromEntries(
    ["scan", "meal-batch", "snapshot"].flatMap((bucket) => [
      [`${bucket}:rejections`, 0],
      [`${bucket}:store_errors`, 0],
    ]),
  );
  for (const match of (await response.text()).matchAll(
    /^hackos_rate_limit_(rejections|store_errors)_total\{bucket="(scan|meal-batch|snapshot)"\} (\d+)$/gm,
  )) {
    values[`${match[2]}:${match[1]}`] = Number(match[3]);
  }
  return values;
}

async function scan(device, operation, path, body, key, expectedItems) {
  const started = performance.now();
  let status = 0;
  let failure;
  try {
    const headers = { "x-test-user-id": String(device.staffId) };
    if (body) headers["content-type"] = "application/json";
    if (key) headers["idempotency-key"] = key;
    const response = await get(path, {
      method: body ? "POST" : "GET",
      headers,
      body: body && JSON.stringify(body),
    });
    status = response.status;
    const result = await response.json();
    if (!response.ok) {
      failure = { code: result.error, retryAfter: response.headers.get("retry-after") };
    } else if (expectedItems !== undefined) {
      assert.equal(result.queued, true);
      assert.equal(result.accepted, expectedItems);
      assert.equal(result.duplicate, 0);
    } else if (operation === "snapshot") {
      assert(result.people.length >= fixture.participants.length, "Incomplete roster");
    }
  } catch (error) {
    failure = error.message;
  }
  samples.push({ operation, latencyMs: performance.now() - started, status, failure });
  return failure === undefined;
}

function summarize(operation) {
  const requests = samples.filter((sample) => sample.operation === operation);
  const successful = requests.filter((sample) => sample.failure === undefined);
  const times = successful.map((sample) => sample.latencyMs).sort((a, b) => a - b);
  return {
    requests: requests.length,
    successful: successful.length,
    p95Ms: times.length ? Math.round(times[Math.ceil(times.length * 0.95) - 1]) : null,
    statuses: Object.fromEntries(
      [...new Set(requests.map((sample) => sample.status))].map((status) => [
        status,
        requests.filter((sample) => sample.status === status).length,
      ]),
    ),
    firstFailure: requests.find((sample) => sample.failure !== undefined)?.failure,
  };
}

const operations = [
  "accreditation",
  "presence-live",
  "presence-replay",
  "meal-live",
  "meal-replay",
  "meal-retry",
  "snapshot",
];
const before = await rateMetrics();
const startsAt = performance.now();
const at = (second) => sleep(Math.max(0, startsAt + second * 1000 - performance.now()));
const devices = Array.from({ length: deviceCount }, (_, index) => ({
  staggerSeconds: (5 * index) / deviceCount,
  staffId: fixture.operators[Math.floor(index / devicesPerStaff)],
  id: `scanner-capacity-${runId}-${index}`,
  door: unassigned.slice(index * live.length, (index + 1) * live.length),
  badges: assigned
    .slice(index * visitsPerDevice, (index + 1) * visitsPerDevice)
    .map((person) => person.badgeId),
}));

await Promise.all(
  devices.flatMap((device) => {
    const presence = (index, time) =>
      scan(
        device,
        time ? "presence-replay" : "presence-live",
        "/api/presence/scan",
        { badgeId: device.badges[index], kind: "in", scannedAt: time },
        `${device.id}-door-${index}`,
      );
    const meal = (operation, indices, key, time) =>
      scan(
        device,
        operation,
        `/api/activities/${fixture.mealActivityId}/meal-scans/batch`,
        {
          deviceId: device.id,
          scans: indices.map((index) => ({
            clientScanId: String(index),
            badgeId: device.badges[index],
            scannedAt: time,
          })),
        },
        `${device.id}-meal-${key}`,
        indices.length,
      );
    const snapshot = () => scan(device, "snapshot", "/api/scanner/snapshot");

    return [
      ...snapshots.map(async (second) => {
        await at(second + device.staggerSeconds);
        await snapshot();
      }),
      (async () => {
        // Each device sends each online wave in order, as an operator alternates stations.
        for (const [index, second] of live.entries()) {
          await at(second + device.staggerSeconds);
          const person = device.door[index];
          await scan(
            device,
            "accreditation",
            "/api/accreditation/check-in-user",
            {
              userId: person.id,
              badgeId: `${device.id}-${index}`,
              method: "nfc",
            },
            `${device.id}-accredit-${index}`,
          );
          await presence(index);
          await meal("meal-live", [index], index);
        }
        await at(reconnectAt);
        const scannedAt = new Date(Date.now() - 30_000).toISOString();
        // Native presence replay is serial per device and pauses on a retryable failure.
        for (let index = live.length; index < visitsPerDevice; index += 1) {
          if (!(await presence(index, scannedAt))) break;
        }
        const backlog = Array.from({ length: replayCount }, (_, index) => index + live.length);
        if (await meal("meal-replay", backlog, "offline", scannedAt)) {
          await meal("meal-retry", backlog, "offline", scannedAt);
        }
        await snapshot();
      })(),
    ];
  }),
);
const requestSeconds = (performance.now() - startsAt) / 1000;
const after = await rateMetrics();
const limiter = Object.fromEntries(
  Object.keys(after).map((key) => [key, after[key] - (before[key] ?? 0)]),
);

const db = new pg.Client({ connectionString: database.toString() });
await db.connect();
let drain;
const drainStarted = performance.now();
try {
  do {
    const result = await db.query(
      `SELECT count(DISTINCT b.id)::int AS batches, count(i.id)::int AS items,
              count(i.id) FILTER (WHERE i.status = 'processed' AND
                (i.result->>'registered')::boolean)::int AS registered
         FROM meal_scan_batches b LEFT JOIN meal_scan_batch_items i ON i.batch_id = b.id
        WHERE b.device_id LIKE $1`,
      [`scanner-capacity-${runId}-%`],
    );
    drain = result.rows[0];
    if (drain.registered === visitsPerDevice * deviceCount) break;
    await sleep(250);
  } while (performance.now() - drainStarted < 30_000);
} finally {
  await db.end();
}
const expectedRequests = [
  live.length,
  live.length,
  replayCount,
  live.length,
  1,
  1,
  snapshots.length + 1,
];
const results = Object.fromEntries(
  operations.map((operation) => [operation, summarize(operation)]),
);
const passed =
  requestSeconds < 60 &&
  Object.values(limiter).every((count) => count === 0) &&
  operations.every(
    (op, index) =>
      results[op].successful === expectedRequests[index] * deviceCount && results[op].p95Ms <= 2000,
  ) &&
  drain.batches === (live.length + 1) * deviceCount &&
  drain.items === visitsPerDevice * deviceCount &&
  drain.registered === drain.items;
console.log(
  JSON.stringify(
    {
      passed,
      participants: fixture.participants.length,
      staff: fixture.operators.length,
      devicesPerStaff,
      replayCount,
      requestSeconds: Number(requestSeconds.toFixed(2)),
      limiter,
      results,
      drain,
      drainAfterTrafficMs: Math.round(performance.now() - drainStarted),
    },
    null,
    2,
  ),
);
if (!passed) process.exitCode = 1;
