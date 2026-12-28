import "./env.js";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { config } from "../../src/config.js";
import { pool } from "../../src/db/pool.js";
import {
  checkPushReceipts,
  PUSH_RECEIPTS_DELAY_MS,
  PUSH_RECEIPTS_QUEUE,
  type PushReceiptJob,
} from "../../src/modules/notifications/channels/push-receipts.js";
import { drainOutboxOnce } from "../../src/modules/notifications/dispatcher.js";
import { notify } from "../../src/modules/notifications/service.js";
import { createUser } from "../helpers.js";
import { enqueueOutbox, getOutboxRow, resetNotificationsState } from "./notif-helpers.js";

/** H51, H55: always stubbed fetch. */

beforeEach(async () => {
  await resetNotificationsState();
});

afterEach(() => {
  vi.unstubAllGlobals();
  config.logExpoPushTickets = false;
  config.logExpoPushUnsafeDebug = false;
});

afterAll(async () => {
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});

async function receiptJobs() {
  const { getQueue } = await import("../../src/lib/queues.js");
  return getQueue(PUSH_RECEIPTS_QUEUE).getJobs(["delayed"]);
}

async function runReceiptJobs(): Promise<void> {
  for (const job of await receiptJobs()) await checkPushReceipts(job.data as PushReceiptJob);
}

async function addPushToken(userId: number, token: string): Promise<void> {
  await pool.query(`INSERT INTO push_tokens (user_id, token) VALUES ($1, $2)`, [userId, token]);
}

async function deliveredPush(payload: Record<string, unknown>, category: string) {
  const userId = await createUser();
  await addPushToken(userId, "ExponentPushToken[queue]");
  await enqueueOutbox(userId, "push", payload, category);

  const fetchMock = vi.fn(
    async () =>
      new Response(JSON.stringify({ data: [{ status: "ok" }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
  );
  vi.stubGlobal("fetch", fetchMock);

  await drainOutboxOnce();

  const [, init] = fetchMock.mock.calls[0] as unknown as [string, { body: string }];
  const [message] = JSON.parse(init.body) as Record<string, unknown>[];
  if (!message) throw new Error("Expected one push message");
  return message;
}

const deliveredQueuePush = (template: string, vars: Record<string, string>) =>
  deliveredPush({ template, vars }, "queue");

describe("push channel", () => {
  it("sends one batched Expo request to all of the user's tokens", async () => {
    const userId = await createUser();
    await addPushToken(userId, "ExponentPushToken[aaa]");
    await addPushToken(userId, "ExponentPushToken[bbb]");
    const id = await enqueueOutbox(userId, "push", {
      template: "queue.called",
      vars: {
        roomName: "Sala 1",
        teamName: "Rocket",
        challengeName: "General",
        locationPrefix: "Floor 2. ",
      },
    });
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);

    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ data: [{ status: "ok" }, { status: "ok" }] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await drainOutboxOnce();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, { body: string }];
    expect(url).toBe("https://exp.host/--/api/v2/push/send");
    const messages = JSON.parse(init.body) as {
      to: string;
      title: string;
      body: string;
      channelId: string;
    }[];
    expect(messages.map((m) => m.to).sort()).toEqual([
      "ExponentPushToken[aaa]",
      "ExponentPushToken[bbb]",
    ]);
    expect(messages[0]!.title).toBe("Go to the door of Sala 1");
    expect(messages[0]!.body).toBe("Floor 2. It's for General. Wait outside until we tell you.");
    expect(messages[0]!.channelId).toBe("default");
    expect((await getOutboxRow(id)).status).toBe("sent");
    expect(info).not.toHaveBeenCalled();
  });

  it("bounds the Expo request with a timeout so a hung provider cannot stall the caller", async () => {
    const { postExpoPushMessages } = await import(
      "../../src/modules/notifications/channels/push.js"
    );
    // Honors the signal like real fetch: never answers, rejects once aborted.
    const fetchMock = vi.fn(
      (_url: string, init: { signal?: AbortSignal }) =>
        new Promise<Response>((_resolve, reject) => {
          if (init.signal?.aborted) reject(init.signal.reason);
          init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => AbortSignal.abort());

    await expect(postExpoPushMessages([{ to: "ExponentPushToken[x]", data: {} }])).rejects.toThrow(
      "Expo push request failed",
    );
    expect(timeout).toHaveBeenCalledWith(15_000);
    timeout.mockRestore();
  });

  it("puts the enter-now action and room in the notification header", async () => {
    const message = await deliveredQueuePush("queue.enter", {
      roomName: "Sala 2",
      challengeName: "Sustainability",
    });
    expect(message).toMatchObject({
      title: "Enter Sala 2 now",
      body: "It's your team's turn for Sustainability.",
    });
  });

  it("uses compact, ready-to-act copy for pre-call notifications (H38)", async () => {
    const message = await deliveredQueuePush("queue.precall", {
      teamName: "Rocket",
      challengeName: "Sustainability",
      etaMinutes: "8",
    });
    expect(message).toMatchObject({
      title: "Get ready: we’ll call you soon",
      body: "Don't go to the room yet. We'll call Rocket for Sustainability in about 8 minutes.",
    });
  });

  it("cuts a text too long for a push at a word, and fits Expo's 4 KB (H50)", async () => {
    const message = await deliveredPush(
      { subject: "🎉 Fiesta ".repeat(60), body: "🎉🎉🎉 ".repeat(2000), announcementId: 12 },
      "announcements",
    );
    expect(message.title).toMatch(/ (?:🎉|Fiesta)…$/u);
    expect(message.body).toMatch(/ 🎉🎉🎉…$/u);
    expect(Buffer.byteLength(JSON.stringify(message))).toBeLessThan(4096);
  });

  it("leaves a text that fits as it was written, line breaks too (H50)", async () => {
    const body = "El autobús sale a las 21:00.\n\nPara en la estación.";
    const message = await deliveredPush({ subject: "Autobús", body }, "announcements");
    expect(message).toMatchObject({ title: "Autobús", body });
  });

  it("sends the ids a tap needs, wherever the sender put them (H51)", async () => {
    const message = await deliveredPush(
      {
        template: "queue.called",
        roomId: 3,
        roomName: "A2.1",
        vars: { challengeId: 7, roomName: "A2.1", teamName: "Rocket", challengeName: "General" },
      },
      "queue",
    );
    expect(message.data).toEqual({
      category: "queue",
      template: "queue.called",
      roomId: 3,
      challengeId: 7,
    });
    expect(message).toMatchObject({
      priority: "high",
      interruptionLevel: "time-sensitive",
      sound: "default",
      // #966: wakes a backgrounded iOS app to refresh its Live Activity.
      _contentAvailable: true,
    });
  });

  it("never sends out the links that confirm or give up a spot (H51)", async () => {
    const message = await deliveredPush(
      {
        template: "application.decision",
        applicationId: 5,
        recipient: "ada@example.test",
        vars: {
          name: "Ada",
          decision: "accepted",
          decisionDetails: "https://hackos.test/applications/confirm#token=secret",
          confirmationExpiresAt: "2026-12-01T10:00:00.000Z",
        },
      },
      "application",
    );
    expect(message.data).toEqual({
      category: "application",
      template: "application.decision",
      applicationId: 5,
    });
  });

  it("marks only Live Activity categories content-available (#966)", async () => {
    const userId = await createUser();
    await addPushToken(userId, "ExponentPushToken[ddd]");
    const categories = ["schedule:12", "queue.staff", "application"];
    for (const category of categories) {
      await enqueueOutbox(userId, "push", { subject: "s", body: "b" }, category);
    }

    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ data: [{ status: "ok" }] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await drainOutboxOnce();

    const sent = new Map<unknown, unknown>();
    for (const [, init] of fetchMock.mock.calls as unknown as [string, { body: string }][]) {
      const [message] = JSON.parse(init.body) as {
        data: { category?: string };
        _contentAvailable?: boolean;
      }[];
      sent.set(message!.data.category, message!._contentAvailable);
    }
    expect(Object.fromEntries(sent)).toEqual({
      "schedule:12": true,
      "queue.staff": undefined,
      application: undefined,
    });
  });

  it("deletes DeviceNotRegistered tokens and still succeeds (token hygiene)", async () => {
    const userId = await createUser();
    await addPushToken(userId, "ExponentPushToken[alive]");
    await addPushToken(userId, "ExponentPushToken[dead]");
    const id = await enqueueOutbox(userId, "push", { subject: "s", body: "b" });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: unknown, init?: { body?: string }) => {
        const messages = JSON.parse(init?.body ?? "[]") as { to: string }[];
        const tickets = messages.map((m) =>
          m.to === "ExponentPushToken[dead]"
            ? { status: "error", message: "gone", details: { error: "DeviceNotRegistered" } }
            : { status: "ok" },
        );
        return new Response(JSON.stringify({ data: tickets }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );

    await drainOutboxOnce();

    expect((await getOutboxRow(id)).status).toBe("sent");
    const { rows } = await pool.query(`SELECT token FROM push_tokens WHERE user_id = $1`, [userId]);
    expect(rows.map((r) => r.token)).toEqual(["ExponentPushToken[alive]"]);
  });

  it("user without tokens is a no-op success, not a retry loop", async () => {
    const userId = await createUser();
    const id = await enqueueOutbox(userId, "push", { subject: "s", body: "b" });

    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await drainOutboxOnce();
    expect(result.sent).toBe(1);
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await getOutboxRow(id)).status).toBe("sent");
  });

  it("non-DeviceNotRegistered ticket errors are retried with backoff", async () => {
    const userId = await createUser();
    await addPushToken(userId, "ExponentPushToken[throttled]");
    const id = await enqueueOutbox(userId, "push", { subject: "s", body: "b" });

    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              data: [
                {
                  status: "error",
                  message: "rate limited",
                  details: { error: "MessageRateExceeded" },
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
      ),
    );

    await drainOutboxOnce();
    const row = await getOutboxRow(id);
    expect(row.status).toBe("queued");
    expect(row.attempts).toBe(1);
    // Persist only the provider's stable error code; the human-readable body
    // may contain token/request data.
    expect(row.last_error).toContain("MessageRateExceeded");
    expect(row.last_error).not.toContain("rate limited");
    // Only DeviceNotRegistered removes a token.
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM push_tokens`);
    expect(rows[0].n).toBe(1);
  });

  it("a partial batch failure counts as delivered, so it is not resent to the tokens that already got it", async () => {
    const userId = await createUser();
    await addPushToken(userId, "ExponentPushToken[ok]");
    await addPushToken(userId, "ExponentPushToken[throttled]");
    const id = await enqueueOutbox(userId, "push", { subject: "s", body: "b" });

    const fetchMock = vi.fn(async (_url: unknown, init?: { body?: string }) => {
      const messages = JSON.parse(init?.body ?? "[]") as { to: string }[];
      const tickets = messages.map((m) =>
        m.to === "ExponentPushToken[throttled]"
          ? { status: "error", message: "rate limited", details: { error: "MessageRateExceeded" } }
          : { status: "ok" },
      );
      return new Response(JSON.stringify({ data: tickets }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    await drainOutboxOnce();

    // Delivered to at least one device — row is done, not queued for a retry
    // that would resend the same push to the token that already got it.
    expect((await getOutboxRow(id)).status).toBe("sent");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("logs only non-identifying provider metadata for a partial failure", async () => {
    const userId = await createUser();
    await pool.query(`INSERT INTO push_tokens (user_id, token, platform) VALUES ($1, $2, $3)`, [
      userId,
      "ExponentPushToken[working-token]",
      "android",
    ]);
    await pool.query(`INSERT INTO push_tokens (user_id, token, platform) VALUES ($1, $2, $3)`, [
      userId,
      "ExponentPushToken[failing-token]",
      "ios",
    ]);
    const id = await enqueueOutbox(userId, "push", { subject: "s", body: "b" });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const previousLogging = config.logExpoPushTickets;
    config.logExpoPushTickets = true;

    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              data: [{ status: "ok" }, { status: "error", message: "APNs credentials missing" }],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
      ),
    );

    await drainOutboxOnce();
    config.logExpoPushTickets = previousLogging;

    expect((await getOutboxRow(id)).status).toBe("sent");
    expect(warn).toHaveBeenCalledWith("Expo push ticket failed", {
      category: "test",
      platform: "ios",
      errorCode: "provider_error",
    });
    expect(JSON.stringify(warn.mock.calls)).not.toContain(String(userId));
    expect(JSON.stringify(warn.mock.calls)).not.toContain("failing-token");
  });

  it("logs successful ticket IDs for receipt lookup", async () => {
    const userId = await createUser();
    await pool.query(`INSERT INTO push_tokens (user_id, token, platform) VALUES ($1, $2, $3)`, [
      userId,
      "ExponentPushToken[working-token]",
      "android",
    ]);
    await enqueueOutbox(userId, "push", { subject: "s", body: "b" });
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const previousLogging = config.logExpoPushTickets;
    config.logExpoPushTickets = true;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith("/getReceipts")) {
          return new Response(JSON.stringify({ data: { "ticket-123": { status: "ok" } } }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ data: [{ status: "ok", id: "ticket-123" }] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );

    await drainOutboxOnce();
    config.logExpoPushTickets = previousLogging;

    expect(info).toHaveBeenCalledWith("Expo push ticket", {
      category: "test",
      platform: "android",
      status: "ok",
      ticketId: "ticket-123",
    });
  });

  it("logs the complete request and response only in unsafe debug mode", async () => {
    const userId = await createUser();
    await addPushToken(userId, "ExponentPushToken[full-debug-token]");
    await enqueueOutbox(userId, "push", {
      template: "queue.called",
      vars: { roomName: "Sala 1", teamName: "Rocket", challengeName: "General" },
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    config.logExpoPushUnsafeDebug = true;

    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/getReceipts")) {
        return new Response(
          JSON.stringify({
            data: {
              "full-debug-ticket": {
                status: "error",
                message: "Failed to authenticate with the FCM server",
                details: { error: "DeveloperError" },
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ data: [{ status: "ok", id: "full-debug-ticket" }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    await drainOutboxOnce();
    await expect(runReceiptJobs()).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[0]).toBe("https://exp.host/--/api/v2/push/getReceipts");
    expect(warn).toHaveBeenCalledWith("Expo push request (unsafe debug)", expect.any(String));

    const responseLog = warn.mock.calls.find(
      ([label]) => label === "Expo push response (unsafe debug)",
    );
    expect(JSON.parse(String(responseLog?.[1]))).toMatchObject({
      userId,
      response: { data: [{ status: "ok", id: "full-debug-ticket" }] },
    });

    const receiptLog = warn.mock.calls.find(
      ([label]) => label === "Expo push receipts (unsafe debug)",
    );
    expect(JSON.parse(String(receiptLog?.[1]))).toMatchObject({
      userId,
      response: {
        data: {
          "full-debug-ticket": {
            status: "error",
            details: { error: "DeveloperError" },
          },
        },
      },
    });
    expect(JSON.stringify(warn.mock.calls)).toContain("ExponentPushToken[full-debug-token]");
  });

  it("drops a token whose delayed receipt says DeviceNotRegistered, with logging off (H51)", async () => {
    const userId = await createUser();
    await addPushToken(userId, "ExponentPushToken[uninstalled]");
    await enqueueOutbox(userId, "push", { subject: "s", body: "b" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        Response.json(
          url.endsWith("/getReceipts")
            ? {
                data: {
                  "late-ticket": { status: "error", details: { error: "DeviceNotRegistered" } },
                },
              }
            : { data: [{ status: "ok", id: "late-ticket" }] },
        ),
      ),
    );

    await drainOutboxOnce();

    const [job] = await receiptJobs();
    expect(job?.opts.delay).toBe(PUSH_RECEIPTS_DELAY_MS);
    expect(JSON.stringify(job?.data)).not.toContain("ExponentPushToken");
    await runReceiptJobs();
    const { rows } = await pool.query(`SELECT 1 FROM push_tokens WHERE user_id = $1`, [userId]);
    expect(rows).toHaveLength(0);
  });

  it("drops every unregistered token in one statement and keeps a re-registered one (H51)", async () => {
    const userId = await createUser();
    for (const name of ["a", "b", "c", "alive"])
      await addPushToken(userId, `ExponentPushToken[${name}]`);
    await enqueueOutbox(userId, "push", { subject: "s", body: "b" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: { body?: string }) => {
        if (url.endsWith("/getReceipts")) {
          return Response.json({
            data: Object.fromEntries(
              ["t-a", "t-b", "t-c"].map((id) => [
                id,
                { status: "error", details: { error: "DeviceNotRegistered" } },
              ]),
            ),
          });
        }
        const messages = JSON.parse(init?.body ?? "[]") as { to: string }[];
        return Response.json({
          data: messages.map((m) => {
            const name = /\[([^[\]]*)\]/.exec(m.to)?.[1];
            return name === "alive" ? { status: "ok" } : { status: "ok", id: `t-${name}` };
          }),
        });
      }),
    );
    await drainOutboxOnce();
    // "c" registers again after the send: its row changed, so the receipt must not delete it.
    await pool.query(
      `UPDATE push_tokens SET updated_at = updated_at + interval '1 minute' WHERE token = $1`,
      ["ExponentPushToken[c]"],
    );

    const deletes: unknown[] = [];
    const query = pool.query.bind(pool) as (...args: unknown[]) => unknown;
    const spy = vi.spyOn(pool, "query").mockImplementation(((...args: unknown[]) => {
      if (String(args[0]).includes("DELETE FROM push_tokens")) deletes.push(args[0]);
      return query(...args);
    }) as never);
    await runReceiptJobs();
    spy.mockRestore();

    expect(deletes).toHaveLength(1);
    const { rows } = await pool.query(
      `SELECT token FROM push_tokens WHERE user_id = $1 ORDER BY token`,
      [userId],
    );
    expect(rows.map((r) => r.token)).toEqual(["ExponentPushToken[alive]", "ExponentPushToken[c]"]);
  });

  it("names the network failure in last_error without the token", async () => {
    const userId = await createUser();
    await addPushToken(userId, "ExponentPushToken[dns]");
    const id = await enqueueOutbox(userId, "push", { subject: "s", body: "b" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed", { cause: { code: "EAI_AGAIN" } });
      }),
    );

    await drainOutboxOnce();

    expect((await getOutboxRow(id)).last_error).toBe("Expo push request failed (EAI_AGAIN)");
  });

  it("retries a 200 response that carries no tickets", async () => {
    const userId = await createUser();
    await addPushToken(userId, "ExponentPushToken[silent]");
    const id = await enqueueOutbox(userId, "push", { subject: "s", body: "b" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({})),
    );

    await drainOutboxOnce();

    expect(await getOutboxRow(id)).toMatchObject({ status: "queued", attempts: 1 });
  });

  it("a SQL error during a send is counted and does not block the next row (H52)", async () => {
    const userId = await createUser();
    await addPushToken(userId, "ExponentPushToken[sqlfail]");
    const poisoned = await enqueueOutbox(userId, "push", { subject: "s", body: "b" });
    const next = await enqueueOutbox(userId, "in_app", { subject: "s", body: "b" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ data: [{ status: "error", details: { error: "DeviceNotRegistered" } }] }),
      ),
    );
    await pool.query(
      `CREATE FUNCTION test_fail_token_delete() RETURNS trigger LANGUAGE plpgsql
         AS $$ BEGIN RAISE EXCEPTION 'boom'; END $$`,
    );
    await pool.query(
      `CREATE TRIGGER test_fail_token_delete BEFORE DELETE ON push_tokens
         FOR EACH ROW EXECUTE FUNCTION test_fail_token_delete()`,
    );
    try {
      await drainOutboxOnce();
    } finally {
      await pool.query(`DROP TRIGGER test_fail_token_delete ON push_tokens`);
      await pool.query(`DROP FUNCTION test_fail_token_delete()`);
    }

    expect(await getOutboxRow(poisoned)).toMatchObject({
      status: "queued",
      attempts: 1,
      last_error: "boom",
    });
    expect((await getOutboxRow(next)).status).toBe("sent");
  });

  it("a stalled send does not block enqueueing for the same person", async () => {
    const userId = await createUser();
    await addPushToken(userId, "ExponentPushToken[stalled]");
    await enqueueOutbox(userId, "push", { subject: "s", body: "b" });
    let release = () => {};
    let started = () => {};
    const sending = new Promise<void>((resolve) => {
      started = resolve;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        started();
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return Response.json({ data: [{ status: "ok" }] });
      }),
    );

    const drain = drainOutboxOnce(1);
    await sending;
    let timer: NodeJS.Timeout | undefined;
    const enqueued = notify(pool, {
      userId,
      category: "announcements",
      channels: ["in_app"],
      payload: { subject: "s", body: "b" },
    });
    try {
      const outcome = await Promise.race([
        enqueued.then(() => "enqueued"),
        new Promise((resolve) => {
          timer = setTimeout(() => resolve("blocked"), 2_000);
        }),
      ]);
      expect(outcome).toBe("enqueued");
    } finally {
      clearTimeout(timer);
      release();
      await drain;
      await enqueued;
    }
  });
});

describe("push receipt check (H51, H55)", () => {
  async function tokenJob(userId: number, token: string, ticketIds: string[]) {
    const { rows } = await pool.query<{ id: number; updated_at: string }>(
      `INSERT INTO push_tokens (user_id, token) VALUES ($1, $2) RETURNING id, updated_at::text AS updated_at`,
      [userId, token],
    );
    return {
      userId,
      category: "queue",
      tickets: ticketIds.map((ticketId) => ({
        ticketId,
        tokenId: rows[0]?.id as number,
        tokenUpdatedAt: rows[0]?.updated_at as string,
        platform: "ios",
      })),
    } satisfies PushReceiptJob;
  }
  const stubReceipts = (data: unknown, status = 200) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ data }, { status })),
    );
  const tokenCount = async (userId: number) =>
    (await pool.query(`SELECT 1 FROM push_tokens WHERE user_id = $1`, [userId])).rows.length;

  it("fails the job on an HTTP error and logs it only when ticket logging is on", async () => {
    const userId = await createUser();
    const job = await tokenJob(userId, "ExponentPushToken[http]", ["t1"]);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    warn.mockClear();
    stubReceipts({}, 503);
    await expect(checkPushReceipts(job)).rejects.toThrow("HTTP 503");
    expect(warn).not.toHaveBeenCalled();

    config.logExpoPushTickets = true;
    await expect(checkPushReceipts(job)).rejects.toThrow("HTTP 503");
    expect(warn).toHaveBeenCalledWith("Expo push receipt lookup failed", {
      category: "queue",
      status: 503,
      errorCode: "http_error",
    });
    warn.mockRestore();
  });

  it("retries while a receipt is still missing and keeps the token", async () => {
    const userId = await createUser();
    const job = await tokenJob(userId, "ExponentPushToken[pending]", ["done", "later"]);
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    config.logExpoPushTickets = true;
    stubReceipts({ done: { status: "ok" } });
    await expect(checkPushReceipts(job)).rejects.toThrow("Expo push receipts pending");
    expect(info).toHaveBeenCalledWith("Expo push receipts pending", {
      category: "queue",
      ticketIds: ["later"],
    });
    expect(info).toHaveBeenCalledWith("Expo push receipt", {
      category: "queue",
      platform: "ios",
      ticketId: "done",
      status: "ok",
    });
    expect(await tokenCount(userId)).toBe(1);
    info.mockRestore();
  });

  it("keeps the token for other provider errors and for a token registered again since the send", async () => {
    const userId = await createUser();
    const job = await tokenJob(userId, "ExponentPushToken[kept]", ["bad", "gone"]);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    config.logExpoPushTickets = true;
    stubReceipts({
      bad: { status: "error", message: "x" },
      gone: { status: "error", details: { error: "MessageRateExceeded" } },
    });
    await checkPushReceipts(job);
    expect(warn).toHaveBeenCalledWith("Expo push receipt failed", {
      category: "queue",
      platform: "ios",
      ticketId: "bad",
      errorCode: "provider_error",
    });
    expect(await tokenCount(userId)).toBe(1);

    stubReceipts({
      bad: { status: "ok" },
      gone: { status: "error", details: { error: "DeviceNotRegistered" } },
    });
    await pool.query(
      `UPDATE push_tokens SET updated_at = now() + interval '1 minute' WHERE user_id = $1`,
      [userId],
    );
    await checkPushReceipts(job);
    expect(await tokenCount(userId)).toBe(1);

    const { rows: current } = await pool.query<{ updated_at: string }>(
      `SELECT updated_at::text AS updated_at FROM push_tokens WHERE user_id = $1`,
      [userId],
    );
    const fresh = job.tickets.map((ticket) => ({
      ...ticket,
      tokenUpdatedAt: current[0]?.updated_at as string,
    }));
    await checkPushReceipts({ ...job, tickets: fresh });
    expect(await tokenCount(userId)).toBe(0);
    warn.mockRestore();
  });
});
