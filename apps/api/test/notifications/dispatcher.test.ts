import "./env.js";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pool } from "../../src/db/pool.js";
import { drainOutboxOnce } from "../../src/modules/notifications/dispatcher.js";
import { notify } from "../../src/modules/notifications/service.js";
import { createUser } from "../helpers.js";
import {
  assignChallengeToRoom,
  createChallenge,
  createRepoWithTeam,
  createRoom,
} from "../queue/fixtures.js";
import {
  enqueueOutbox,
  getOutboxRow,
  makeDueNow,
  resetNotificationsState,
} from "./notif-helpers.js";

/** H52, docs/product/rules.md §5.4 */

beforeEach(async () => {
  await resetNotificationsState();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(async () => {
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});

async function addPushToken(userId: number, token: string): Promise<void> {
  await pool.query(`INSERT INTO push_tokens (user_id, token) VALUES ($1, $2)`, [userId, token]);
}

describe("notify() preference expansion (H51)", () => {
  it("skips channels the user disabled; no row means enabled", async () => {
    const userId = await createUser();
    await pool.query(
      `INSERT INTO notification_preferences (user_id, category, channel, enabled)
       VALUES ($1, 'announcements', 'email', false)`,
      [userId],
    );

    const ids = await notify(pool, {
      userId,
      category: "announcements",
      payload: { template: "generic", subject: "s", body: "b" },
    });

    const { rows } = await pool.query(
      `SELECT channel FROM notification_outbox WHERE user_id = $1 ORDER BY channel`,
      [userId],
    );
    expect(ids).toHaveLength(2);
    expect(rows.map((r) => r.channel)).toEqual(["in_app", "push"]);
  });

  it("category 'queue' is mandatory: delivered even when every channel is disabled (H51)", async () => {
    const userId = await createUser();
    for (const channel of ["in_app", "email", "push"]) {
      await pool.query(
        `INSERT INTO notification_preferences (user_id, category, channel, enabled)
         VALUES ($1, 'queue', $2, false)`,
        [userId, channel],
      );
    }

    await notify(pool, {
      userId,
      category: "queue",
      payload: { template: "queue.called", vars: { roomName: "A" } },
    });

    const { rows } = await pool.query(
      `SELECT channel FROM notification_outbox WHERE user_id = $1`,
      [userId],
    );
    expect(rows.map((r) => r.channel).sort()).toEqual(["email", "in_app", "push"]);
  });
});

describe("drainOutboxOnce", () => {
  it("marks in_app rows sent immediately — the row is the inbox item", async () => {
    const userId = await createUser();
    const id = await enqueueOutbox(userId, "in_app", { subject: "hello", body: "world" });

    const result = await drainOutboxOnce();

    expect(result.sent).toBe(1);
    const row = await getOutboxRow(id);
    expect(row.status).toBe("sent");
    expect(row.sent_at).not.toBeNull();
    expect(row.read_at).toBeNull();
  });

  it("applies exponential backoff on failure and stores last_error (H52)", async () => {
    const userId = await createUser();
    await addPushToken(userId, "ExponentToken[1]");
    const id = await enqueueOutbox(userId, "push", { subject: "x", body: "y" });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("boom", { status: 500 })),
    );

    await drainOutboxOnce();
    const afterFirst = await getOutboxRow(id);
    expect(afterFirst.status).toBe("queued");
    expect(afterFirst.attempts).toBe(1);
    expect(afterFirst.last_error).toContain("500");
    const firstDelayMs = afterFirst.next_attempt_at.getTime() - Date.now();
    expect(firstDelayMs).toBeGreaterThan(20_000); // ~30s

    // Not due yet: a second drain must not claim it.
    const idle = await drainOutboxOnce();
    expect(idle.claimed).toBe(0);

    await makeDueNow(id);
    await drainOutboxOnce();
    const afterSecond = await getOutboxRow(id);
    expect(afterSecond.status).toBe("queued");
    expect(afterSecond.attempts).toBe(2);
    const secondDelayMs = afterSecond.next_attempt_at.getTime() - Date.now();
    expect(secondDelayMs).toBeGreaterThan(firstDelayMs); // exponential growth (~60s)
  });

  it("parks the row as failed after the attempt cap — never silently dropped", async () => {
    const userId = await createUser();
    await addPushToken(userId, "CapToken[1]");
    const id = await enqueueOutbox(userId, "push", { subject: "x", body: "y" });
    await pool.query(`UPDATE notification_outbox SET attempts = 7 WHERE id = $1`, [id]);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("still down", { status: 503 })),
    );

    const result = await drainOutboxOnce();
    expect(result.parked).toBe(1);

    const row = await getOutboxRow(id);
    expect(row.status).toBe("failed");
    expect(row.attempts).toBe(8);
    expect(row.last_error).toContain("503");
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM notification_outbox`);
    expect(rows[0].n).toBe(1);
  });

  it("delivers each user's push once across concurrent drains (H52)", async () => {
    const tokens = ["ConcToken[0]", "ConcToken[1]"];
    const ids = [];
    for (const token of tokens) {
      const userId = await createUser();
      await addPushToken(userId, token);
      ids.push(await enqueueOutbox(userId, "push", { subject: "Notice", body: "Body" }));
    }

    let releaseFirst!: () => void;
    const firstDelivery = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const delivered: string[] = [];
    vi.stubGlobal("fetch", async (_url: unknown, init?: { body?: string }) => {
      const messages = JSON.parse(init?.body ?? "[]") as { to: string }[];
      const isFirstDelivery = delivered.length === 0;
      delivered.push(...messages.map(({ to }) => to));
      if (isFirstDelivery) await firstDelivery;
      return Response.json({ data: messages.map(() => ({ status: "ok" })) });
    });

    const first = drainOutboxOnce(1);
    let second: ReturnType<typeof drainOutboxOnce> | undefined;
    try {
      await expect.poll(() => delivered, { timeout: 5000 }).toHaveLength(1);
      second = drainOutboxOnce(1);
      await expect.poll(() => delivered, { timeout: 5000 }).toHaveLength(2);
    } finally {
      releaseFirst();
      await Promise.all([first, second]);
    }

    expect(delivered.sort()).toEqual(tokens);
    for (const id of ids) expect((await getOutboxRow(id)).status).toBe("sent");
  });

  it("holds no transaction and no claimable row while the provider is slow (#1817)", async () => {
    const userId = await createUser();
    await addPushToken(userId, "SlowToken[1]");
    const id = await enqueueOutbox(userId, "push", { subject: "Notice", body: "Body" });
    let sends = 0;
    let release!: () => void;
    const answered = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.stubGlobal("fetch", async () => {
      sends += 1;
      await answered;
      return Response.json({ data: [{ status: "ok" }] });
    });

    const drain = drainOutboxOnce(1);
    try {
      await expect.poll(() => sends, { timeout: 5000 }).toBe(1);
      const { rows } = await pool.query(
        `SELECT count(*)::int AS open FROM pg_stat_activity
          WHERE datname = current_database() AND state LIKE 'idle in transaction%'`,
      );
      expect(rows[0].open).toBe(0);
      expect((await drainOutboxOnce(1)).claimed).toBe(0);
    } finally {
      release();
      await drain;
    }
    expect(sends).toBe(1);
    expect((await getOutboxRow(id)).status).toBe("sent");
  });

  it("sends a row again once the lease of a dead worker ends (H52, #1817)", async () => {
    const userId = await createUser();
    await addPushToken(userId, "LeaseToken[1]");
    const id = await enqueueOutbox(userId, "push", { subject: "Notice", body: "Body" });
    let sends = 0;
    let failFirst!: () => void;
    const firstFails = new Promise<void>((resolve) => {
      failFirst = resolve;
    });
    vi.stubGlobal("fetch", async () => {
      sends += 1;
      if (sends > 1) return Response.json({ data: [{ status: "ok" }] });
      await firstFails;
      return new Response("late failure", { status: 500 });
    });

    const stalled = drainOutboxOnce(1);
    try {
      await expect.poll(() => sends, { timeout: 5000 }).toBe(1);
      await makeDueNow(id);
      expect((await drainOutboxOnce(1)).sent).toBe(1);
    } finally {
      failFirst();
      await stalled;
    }
    expect(await getOutboxRow(id)).toMatchObject({ status: "sent", attempts: 0, last_error: null });
  });

  it("skips an account being removed without blocking later rows (H54)", async () => {
    const closing = await createUser();
    const blocked = await enqueueOutbox(closing, "in_app", { subject: "x" });
    const deliverable = await enqueueOutbox(await createUser(), "in_app", { subject: "y" });
    await pool.query(`UPDATE users SET account_state = 'removal_pending' WHERE id = $1`, [closing]);

    expect(await drainOutboxOnce()).toMatchObject({ claimed: 1, sent: 1 });
    expect((await getOutboxRow(deliverable)).status).toBe("sent");
    expect((await getOutboxRow(blocked)).status).toBe("queued");
  });

  it("survives a removal that starts during the send (H54, #1817)", async () => {
    const userId = await createUser();
    await addPushToken(userId, "ClosingToken[1]");
    await enqueueOutbox(userId, "push", { subject: "Notice", body: "Body" });
    const later = await enqueueOutbox(await createUser(), "in_app", { subject: "y" });
    vi.stubGlobal("fetch", async () => {
      await pool.query(`UPDATE users SET account_state = 'removal_pending' WHERE id = $1`, [
        userId,
      ]);
      return Response.json({ data: [{ status: "ok" }] });
    });

    expect(await drainOutboxOnce()).toMatchObject({ claimed: 2, sent: 2 });
    expect((await getOutboxRow(later)).status).toBe("sent");
  });

  it("parks a queue.called push as superseded once the entry has moved on (H51, H52)", async () => {
    const userId = await createUser();
    await addPushToken(userId, "StaleToken[1]");
    const challengeId = await createChallenge();
    const roomId = await createRoom();
    await assignChallengeToRoom(roomId, challengeId);
    const { repoId } = await createRepoWithTeam();
    const { rows: entryRows } = await pool.query(
      `INSERT INTO queue_entries (challenge_id, repo_id, status, position, assigned_room_id)
       VALUES ($1, $2, 'waiting', 0, NULL) RETURNING id`,
      [challengeId, repoId],
    );
    const entryId = entryRows[0].id;
    // Entry was called to roomId when the push was first queued...
    await pool.query(
      `UPDATE queue_entries SET status = 'called', assigned_room_id = $1 WHERE id = $2`,
      [roomId, entryId],
    );
    const id = await enqueueOutbox(
      userId,
      "push",
      { entryId, roomId, template: "queue.called", vars: { roomName: "A" } },
      "queue",
    );
    // ...but by the time the push is dispatched the team already requeued —
    // the delayed "you were called" would now be stale/duplicate-feeling.
    await pool.query(
      `UPDATE queue_entries SET status = 'waiting', assigned_room_id = NULL WHERE id = $1`,
      [entryId],
    );

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("should never call Expo for a superseded row");
      }),
    );

    const result = await drainOutboxOnce();
    expect(result.superseded).toBe(1);
    expect(result.sent).toBe(0);

    const row = await getOutboxRow(id);
    expect(row.status).toBe("superseded");
  });

  it("supersedes a queue.called email once the turn has moved on (H51, H52)", async () => {
    const userId = await createUser();
    const challengeId = await createChallenge();
    const { repoId } = await createRepoWithTeam();
    const { rows } = await pool.query(
      `INSERT INTO queue_entries (challenge_id, repo_id, status, position)
       VALUES ($1, $2, 'waiting', 0) RETURNING id`,
      [challengeId, repoId],
    );
    const id = await enqueueOutbox(
      userId,
      "email",
      { entryId: rows[0].id, roomId: 1, template: "queue.called", vars: { roomName: "A" } },
      "queue",
    );

    expect((await drainOutboxOnce()).superseded).toBe(1);
    expect((await getOutboxRow(id)).status).toBe("superseded");
  });

  it("raw INSERT compatibility: sibling-style rows without notify() are dispatched", async () => {
    const userId = await createUser();
    const id = await enqueueOutbox(
      userId,
      "in_app",
      { template: "generic", subject: "raw" },
      "queue",
    );
    const result = await drainOutboxOnce();
    expect(result.sent).toBe(1);
    expect((await getOutboxRow(id)).status).toBe("sent");
  });
});
