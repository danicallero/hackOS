import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requestAdmissionOldestLeaseSeconds } from "../src/lib/metrics.js";
import { RequestAdmission } from "../src/lib/request-admission.js";
import {
  classifyRequestLane,
  laneForSseTopic,
  metricTopicForSse,
  type RequestLane,
} from "../src/lib/request-lanes.js";

describe("event-day request lanes (#544)", () => {
  // #1113: record the order in which waiters are admitted and assert it.
  const admitted: string[] = [];
  const track = (admission: RequestAdmission, name: string, lane: RequestLane, role?: number) =>
    admission.acquire(lane, role).then((lease) => {
      admitted.push(name);
      return lease;
    });
  beforeEach(() => {
    admitted.length = 0;
  });

  it("keeps a high-priority slot available while best-effort work is active", async () => {
    const admission = new RequestAdmission({
      maxConcurrent: 2,
      reservedHighPriority: 1,
      maxBestEffortPending: 1,
    });
    const participant = await admission.acquire("P3");
    const queuedParticipant = track(admission, "queued-participant", "P3");
    await Promise.resolve();
    expect(admission.activeCount).toBe(1);
    expect(admission.queuedCount).toBe(1);

    // The reserved slot goes to P0 immediately while P3 stays pending.
    const operator = await admission.acquire("P0");
    expect(admission.activeCount).toBe(2);
    expect(admitted).toEqual([]);

    operator.release();
    participant.release();
    (await queuedParticipant).release();
    expect(admitted).toEqual(["queued-participant"]);
    expect(admission.activeCount).toBe(0);
  });

  it("sheds only bounded best-effort waiters", async () => {
    const admission = new RequestAdmission({
      maxConcurrent: 1,
      reservedHighPriority: 0,
      maxBestEffortPending: 1,
    });
    const active = await admission.acquire("P3");
    const waiting = track(admission, "best-effort", "P3");

    await expect(admission.acquire("P3")).rejects.toMatchObject({
      statusCode: 429,
      code: "too_many_requests",
    });
    expect(admission.queuedCount).toBe(1);
    // P0 is never rejected by the best-effort bound and takes the next slot.
    const operationalWaiting = track(admission, "operational", "P0");
    expect(admission.queuedCount).toBe(2);
    active.release();
    const operational = await operationalWaiting;
    operational.release();
    (await waiting).release();
    expect(admitted).toEqual(["operational", "best-effort"]);
  });

  it("serves the highest-position role before lower roles across lanes", async () => {
    const admission = new RequestAdmission({
      maxConcurrent: 1,
      reservedHighPriority: 0,
    });
    const active = await admission.acquire("P0", 500);
    const lowerRole = track(admission, "lower-role-P0", "P0", 5_000);
    const higherRole = track(admission, "higher-role-P3", "P3", 19_000);

    active.release();
    (await higherRole).release();
    (await lowerRole).release();
    expect(admitted).toEqual(["higher-role-P3", "lower-role-P0"]);
  });

  it("keeps reserved capacity from authenticated best-effort requests", async () => {
    const admission = new RequestAdmission({
      maxConcurrent: 2,
      reservedHighPriority: 1,
    });
    const activeParticipant = await admission.acquire("P3", 500);
    const waitingSponsor = track(admission, "sponsor", "P3", 1_000);
    const activeOperational = await admission.acquire("P0", 5_000);
    await Promise.resolve();

    // Reserved slot is taken by P0; the best-effort sponsor must keep waiting.
    expect(admission.activeCount).toBe(2);
    expect(admission.queuedCount).toBe(1);
    expect(admitted).toEqual([]);

    activeParticipant.release();
    await Promise.resolve();
    // One slot is free but it is the reserved one, so P3 is still not admitted.
    expect(admitted).toEqual([]);

    activeOperational.release();
    (await waitingSponsor).release();
    expect(admitted).toEqual(["sponsor"]);
  });

  it("keeps the endpoint lane ordering for users at the same role level", async () => {
    const admission = new RequestAdmission({
      maxConcurrent: 1,
      reservedHighPriority: 0,
    });
    const active = await admission.acquire("P3", 500);
    const participantPath = track(admission, "participant-P3", "P3", 500);
    const operationalPath = track(admission, "operational-P0", "P0", 500);

    active.release();
    (await operationalPath).release();
    (await participantPath).release();
    expect(admitted).toEqual(["operational-P0", "participant-P3"]);
  });

  it("classifies operational, collaboration, public-TV and participant paths", () => {
    expect(classifyRequestLane({ url: "/api/queue/stream", method: "GET" })).toBe("P0");
    expect(classifyRequestLane({ url: "/api/queue/entries/42/stream", method: "GET" })).toBe("P1");
    expect(classifyRequestLane({ url: "/api/tv/rooms", method: "GET" })).toBe("P2");
    expect(classifyRequestLane({ url: "/api/queue/me", method: "GET", userId: 7 })).toBe("P3");
  });

  it("keeps SSE metric topics bounded while retaining lane ownership", () => {
    expect(laneForSseTopic("queue-review:123")).toBe("P1");
    expect(metricTopicForSse("queue-review:123")).toBe("queue-review");
    expect(laneForSseTopic("user:456")).toBe("P3");
    expect(metricTopicForSse("user:456")).toBe("user");
  });
});

describe("admission lease maximum hold time (#1367)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("force-releases a leaked lease once and admits the next waiter", async () => {
    vi.useFakeTimers();
    const expired: string[] = [];
    const admission = new RequestAdmission({
      maxConcurrent: 1,
      reservedHighPriority: 0,
      maxHoldMs: 1_000,
      onLeaseExpired: (lease) => expired.push(lease.lane),
    });
    const leaked = await admission.acquire("P3");
    const waiting = admission.acquire("P3");
    expect(admission.queuedCount).toBe(1);

    vi.advanceTimersByTime(999);
    expect(admission.activeCount).toBe(1);
    expect(leaked.expired).toBe(false);

    vi.advanceTimersByTime(1);
    expect(leaked.expired).toBe(true);
    expect(expired).toEqual(["P3"]);
    const next = await waiting;
    expect(admission.activeCount).toBe(1);

    // A request that completes after its lease expired must not free the
    // slot now held by another request.
    leaked.release();
    leaked.release();
    expect(admission.activeCount).toBe(1);
    next.release();
    expect(admission.activeCount).toBe(0);
    vi.advanceTimersByTime(10_000);
    expect(expired).toEqual(["P3"]);
    expect(admission.activeCount).toBe(0);
  });

  it("does not expire a lease released before the deadline", async () => {
    vi.useFakeTimers();
    const onLeaseExpired = vi.fn();
    const admission = new RequestAdmission({
      maxConcurrent: 1,
      maxHoldMs: 1_000,
      onLeaseExpired,
    });
    const lease = await admission.acquire("P0");
    vi.advanceTimersByTime(500);
    lease.release();
    vi.advanceTimersByTime(5_000);
    expect(onLeaseExpired).not.toHaveBeenCalled();
    expect(lease.expired).toBe(false);
    expect(admission.activeCount).toBe(0);
  });

  it("reports the age of the oldest best-effort waiter", async () => {
    vi.useFakeTimers({ toFake: ["hrtime"] });
    const admission = new RequestAdmission({ maxConcurrent: 1, reservedHighPriority: 0 });
    expect(admission.health()).toEqual({ active: 0, queued: 0, oldestBestEffortWaitSeconds: 0 });
    const active = await admission.acquire("P0");
    const operational = admission.acquire("P0");
    const participant = admission.acquire("P3");
    vi.advanceTimersByTime(20);
    const health = admission.health();
    expect(health.active).toBe(1);
    expect(health.queued).toBe(2);
    expect(health.oldestBestEffortWaitSeconds).toBeGreaterThan(0.01);
    expect(admission.oldestWaitSeconds(["P1"])).toBe(0);

    active.release();
    (await operational).release();
    (await participant).release();
    expect(admission.health()).toEqual({ active: 0, queued: 0, oldestBestEffortWaitSeconds: 0 });
  });

  it("tracks the age of the longest-held lease", async () => {
    vi.useFakeTimers({ toFake: ["hrtime"] });
    const admission = new RequestAdmission({ maxConcurrent: 2 });
    expect(admission.oldestLeaseSeconds()).toBe(0);
    const first = await admission.acquire("P3");
    vi.advanceTimersByTime(20);
    const second = await admission.acquire("P0");
    expect(admission.oldestLeaseSeconds()).toBeGreaterThan(0.01);
    // The scrape-time gauge samples the most recently built HTTP gate.
    const sampled = (await requestAdmissionOldestLeaseSeconds.get()).values[0]!.value;
    expect(sampled).toBeGreaterThan(0.01);
    first.release();
    expect(admission.oldestLeaseSeconds()).toBeLessThan(0.01);
    second.release();
    expect(admission.oldestLeaseSeconds()).toBe(0);
  });
});

describe("admission maximum wait (#1367)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("rejects a waiter after the maximum wait and never admits it later", async () => {
    vi.useFakeTimers();
    const admission = new RequestAdmission({
      maxConcurrent: 1,
      reservedHighPriority: 0,
      maxWaitMs: 1_000,
      waitTimeoutError: (lane) => new Error(`busy ${lane}`),
    });
    const active = await admission.acquire("P3");
    const waiting = admission.acquire("P3");
    const outcome = waiting.then(
      () => "admitted",
      (err: Error) => err.message,
    );
    vi.advanceTimersByTime(999);
    expect(admission.queuedCount).toBe(1);
    vi.advanceTimersByTime(1);
    expect(await outcome).toBe("busy P3");
    expect(admission.queuedCount).toBe(0);

    // The slot freed afterwards goes to nobody; the gate is idle again.
    active.release();
    expect(admission.activeCount).toBe(0);
  });

  it("does not time out a waiter admitted before the deadline", async () => {
    vi.useFakeTimers();
    const admission = new RequestAdmission({
      maxConcurrent: 1,
      reservedHighPriority: 0,
      maxWaitMs: 1_000,
    });
    const active = await admission.acquire("P0");
    const waiting = admission.acquire("P0");
    vi.advanceTimersByTime(500);
    active.release();
    const next = await waiting;
    vi.advanceTimersByTime(5_000);
    expect(admission.activeCount).toBe(1);
    next.release();
    expect(admission.activeCount).toBe(0);
  });
});
