import "./env.js";
import "./wallet-fixtures.js";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createUser, truncateAll } from "../helpers.js";
import { issueTicket } from "./fixtures.js";
import { googleProviderFetch, stubGoogleProvider } from "./google-provider-fixtures.js";

/**
 * H28. Wallet operation delivery: eligibility is rechecked per pass, Apple
 * devices are pushed and pruned, Google alerts and refreshes go through the
 * provider API, and failures retry with backoff. Only Apple's and Google's
 * network edges are stubbed; the database is real.
 */

const applePush = vi.hoisted(() => ({ outcomes: new Map<string, "gone" | "fail">() }));
vi.mock("../../src/modules/logistics/apple-push.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/modules/logistics/apple-push.js")>();
  return {
    ...actual,
    sendApplePush: vi.fn(async (token: string) => {
      const outcome = applePush.outcomes.get(token);
      if (outcome === "gone") throw new actual.ApplePushUnregisteredError("gone");
      if (outcome === "fail") throw new Error(`push ${token} failed`);
    }),
  };
});

const alert = {
  en: { title: "Doors open", body: "Come in" },
  es: { title: "Abren las puertas", body: "Pasa" },
  gl: { title: "Abren as portas", body: "Pasa" },
};

beforeEach(async () => {
  stubGoogleProvider();
  applePush.outcomes.clear();
  await truncateAll();
});
afterEach(() => {
  vi.unstubAllGlobals();
});
afterAll(async () => {
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  const { pool } = await import("../../src/db/pool.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});

async function holder(
  platform: "apple" | "google",
  opts: {
    language?: string;
    purpose?: "ticket" | "badge";
    googleType?: "generic" | "event_ticket";
  } = {},
) {
  const { pool } = await import("../../src/db/pool.js");
  const userId = await createUser({ name: "Holder" });
  await issueTicket(userId);
  if (opts.language)
    await pool.query(`UPDATE users SET language=$2 WHERE id=$1`, [userId, opts.language]);
  const { rows } = await pool.query(
    `INSERT INTO wallet_passes
       (user_id, purpose, platform, serial_number, authentication_token, google_object_id, google_object_type)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [
      userId,
      opts.purpose ?? "ticket",
      platform,
      `sn-${crypto.randomUUID()}`,
      `at-${crypto.randomUUID()}`,
      platform === "google" ? `test-issuer.${crypto.randomUUID()}` : null,
      platform === "google" ? (opts.googleType ?? "event_ticket") : null,
    ],
  );
  return { userId, passId: rows[0].id as number };
}

async function device(passId: number, token: string) {
  const { pool } = await import("../../src/db/pool.js");
  await pool.query(
    `INSERT INTO wallet_pass_devices(pass_id, device_library_identifier, push_token) VALUES ($1, $2, $3)`,
    [passId, `dev-${token}`, token],
  );
}

async function delivery(passId: number) {
  const { pool } = await import("../../src/db/pool.js");
  const { rows } = await pool.query(
    `SELECT status, attempts, last_error, next_attempt_at > now() AS deferred
       FROM wallet_operation_passes WHERE pass_id = $1`,
    [passId],
  );
  return rows[0];
}

async function operations() {
  return import("../../src/modules/logistics/wallet-operations.js");
}

describe("creating wallet operations (H28)", () => {
  it("replays the same key and rejects the key for a different operation", async () => {
    const actor = await createUser();
    await holder("apple");
    const { createWalletOperation } = await operations();
    const first = await createWalletOperation(actor, "key-1", "alert", alert);
    expect(first.total).toBe(1);
    await expect(createWalletOperation(actor, "key-1", "alert", alert)).resolves.toEqual(first);
    await expect(createWalletOperation(actor, "key-1", "refresh")).rejects.toMatchObject({
      statusCode: 409,
    });
    await expect(
      createWalletOperation(actor, "key-1", "alert", { ...alert, en: { title: "x", body: "y" } }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("allows three alerts per 24 hours but unlimited refreshes", async () => {
    const actor = await createUser();
    const { createWalletOperation } = await operations();
    for (const key of ["a", "b", "c"]) await createWalletOperation(actor, key, "alert", alert);
    await expect(createWalletOperation(actor, "d", "alert", alert)).rejects.toMatchObject({
      statusCode: 429,
    });
    await expect(createWalletOperation(actor, "e", "refresh")).resolves.toMatchObject({ total: 0 });
  });
});

describe("delivering wallet operations (H28)", () => {
  it("skips a pass whose holder lost event access or whose pass was voided", async () => {
    const actor = await createUser();
    const lost = await holder("apple");
    const voided = await holder("apple");
    await device(lost.passId, "t-lost");
    await device(voided.passId, "t-voided");
    const { createWalletOperation, processWalletOperations } = await operations();
    await createWalletOperation(actor, "skip", "refresh");
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(`DELETE FROM user_roles WHERE user_id = $1`, [lost.userId]);
    await pool.query(`UPDATE wallet_passes SET status='voided' WHERE id = $1`, [voided.passId]);

    expect(await processWalletOperations()).toBe(2);
    expect(await delivery(lost.passId)).toMatchObject({ status: "skipped", attempts: 1 });
    expect(await delivery(voided.passId)).toMatchObject({ status: "skipped", attempts: 1 });
  });

  it("claims nothing while the current edition is closed", async () => {
    const actor = await createUser();
    const { passId } = await holder("apple");
    await device(passId, "t-closed");
    const { createWalletOperation, processWalletOperations } = await operations();
    await createWalletOperation(actor, "closed", "refresh");
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(
      `UPDATE editions SET status='closed', closed_at=now() WHERE event_key=current_edition()`,
    );
    expect(await processWalletOperations()).toBe(0);
    expect(await delivery(passId)).toMatchObject({ status: "queued", attempts: 0 });
  });

  it("skips an Apple pass with no registered device", async () => {
    const actor = await createUser();
    const { passId } = await holder("apple");
    const { createWalletOperation, processWalletOperations } = await operations();
    await createWalletOperation(actor, "nodev", "refresh");
    await processWalletOperations();
    expect(await delivery(passId)).toMatchObject({
      status: "skipped",
      last_error: "No registered Apple Wallet device",
    });
  });

  it("prunes devices APNs reports gone and still marks the delivery sent", async () => {
    const actor = await createUser();
    const { passId } = await holder("apple");
    await device(passId, "t-live");
    await device(passId, "t-gone");
    applePush.outcomes.set("t-gone", "gone");
    const { createWalletOperation, processWalletOperations } = await operations();
    await createWalletOperation(actor, "gone", "refresh");
    await processWalletOperations();
    expect(await delivery(passId)).toMatchObject({ status: "sent", last_error: null });
    const { pool } = await import("../../src/db/pool.js");
    const left = await pool.query(`SELECT push_token FROM wallet_pass_devices WHERE pass_id=$1`, [
      passId,
    ]);
    expect(left.rows).toEqual([{ push_token: "t-live" }]);
  });

  it("requeues a failed push with backoff, then fails after five attempts", async () => {
    const actor = await createUser();
    const { passId } = await holder("apple");
    await device(passId, "t-flaky");
    applePush.outcomes.set("t-flaky", "fail");
    const { createWalletOperation, processWalletOperations } = await operations();
    await createWalletOperation(actor, "retry", "refresh");
    await processWalletOperations();
    expect(await delivery(passId)).toMatchObject({
      status: "queued",
      attempts: 1,
      last_error: "Apple Wallet refresh failed",
      deferred: true,
    });

    const { pool } = await import("../../src/db/pool.js");
    await pool.query(`UPDATE wallet_operation_passes SET attempts=4, next_attempt_at=now()`);
    await processWalletOperations();
    expect(await delivery(passId)).toMatchObject({ status: "failed", attempts: 5 });
  });

  it("backs off exponentially and caps the delay at five minutes", async () => {
    const actor = await createUser();
    const { passId } = await holder("apple");
    await device(passId, "t-backoff");
    applePush.outcomes.set("t-backoff", "fail");
    const { createWalletOperation, processWalletOperations } = await operations();
    await createWalletOperation(actor, "backoff", "refresh");
    const { pool } = await import("../../src/db/pool.js");
    const delays: number[] = [];
    for (const attempts of [0, 1, 2, 3, 4]) {
      await pool.query(
        `UPDATE wallet_operation_passes SET attempts=$1, status='queued', next_attempt_at=now()`,
        [attempts],
      );
      await processWalletOperations();
      const { rows } = await pool.query(
        `SELECT round(extract(epoch FROM next_attempt_at - now()))::int AS delay FROM wallet_operation_passes`,
      );
      delays.push(rows[0].delay);
    }
    expect(delays).toEqual([5, 10, 20, 40, 80]);
    await pool.query(
      `UPDATE wallet_operation_passes SET attempts=9, status='queued', next_attempt_at=now()`,
    );
    await processWalletOperations();
    const { rows } = await pool.query(
      `SELECT round(extract(epoch FROM next_attempt_at - now()))::int AS delay FROM wallet_operation_passes`,
    );
    expect(rows[0].delay).toBe(300);
  });

  it("sends a Google alert in the holder's language, falling back to English", async () => {
    const actor = await createUser();
    const spanish = await holder("google", { language: "es" });
    const unknown = await holder("google", { language: "fr" });
    const { createWalletOperation, processWalletOperations } = await operations();
    const op = await createWalletOperation(actor, "galert", "alert", alert);
    await processWalletOperations();
    expect(await delivery(spanish.passId)).toMatchObject({ status: "sent" });
    expect(await delivery(unknown.passId)).toMatchObject({ status: "sent" });
    const messages = googleProviderFetch.mock.calls
      .filter(([url]) => url.endsWith("/addMessage"))
      .map(([, init]) => JSON.parse(init!.body as string).message);
    expect(messages.map((m) => m.header).sort()).toEqual(["Abren las puertas", "Doors open"]);
    expect(messages.every((m) => m.id === op.id && m.messageType === "TEXT_AND_NOTIFY")).toBe(true);
  });

  it("does not repeat a Google alert Google already recorded", async () => {
    const actor = await createUser();
    const { passId } = await holder("google");
    const { createWalletOperation, processWalletOperations } = await operations();
    const op = await createWalletOperation(actor, "gdup", "alert", alert);
    googleProviderFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === "https://oauth2.googleapis.com/token")
        return new Response(JSON.stringify({ access_token: "t", expires_in: 3600 }), {
          status: 200,
        });
      if (!init?.method)
        return new Response(JSON.stringify({ messages: [{ id: op.id }] }), { status: 200 });
      return new Response("{}", { status: 200 });
    });
    await processWalletOperations();
    expect(await delivery(passId)).toMatchObject({ status: "sent" });
    expect(googleProviderFetch.mock.calls.some(([url]) => url.endsWith("/addMessage"))).toBe(false);
  });

  it("refreshes the shared Event Ticket class once per operation", async () => {
    const actor = await createUser();
    const first = await holder("google");
    const second = await holder("google");
    const { createWalletOperation, processWalletOperations } = await operations();
    await createWalletOperation(actor, "gref", "refresh");
    await processWalletOperations();
    expect(await delivery(first.passId)).toMatchObject({ status: "sent" });
    expect(await delivery(second.passId)).toMatchObject({ status: "sent" });
    const patches = (resource: string) =>
      googleProviderFetch.mock.calls.filter(
        ([url, init]) => url.includes(`/${resource}/`) && init?.method === "PATCH",
      );
    expect(patches("eventTicketClass")).toHaveLength(1);
    expect(patches("eventTicketObject")).toHaveLength(2);
  });

  it("refreshes a generic badge object without touching the ticket class", async () => {
    const actor = await createUser();
    const { passId } = await holder("google", { purpose: "badge", googleType: "generic" });
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(
      `UPDATE users SET badge_id='BADGE-OPS' WHERE id=(SELECT user_id FROM wallet_passes WHERE id=$1)`,
      [passId],
    );
    const { createWalletOperation, processWalletOperations } = await operations();
    await createWalletOperation(actor, "gbadge", "refresh");
    await processWalletOperations();
    expect(await delivery(passId)).toMatchObject({ status: "sent" });
    const urls = googleProviderFetch.mock.calls.map(([url]) => url);
    expect(urls.some((url) => url.includes("/eventTicketClass/"))).toBe(false);
    expect(urls.some((url) => url.includes("/genericObject/"))).toBe(true);
  });

  it("works through at most 25 deliveries per run", async () => {
    const actor = await createUser();
    const { pool } = await import("../../src/db/pool.js");
    const { passId } = await holder("apple");
    await device(passId, "t-many");
    const { createWalletOperation, processWalletOperations } = await operations();
    await createWalletOperation(actor, "many", "refresh");
    for (let i = 0; i < 26; i++) {
      const extra = await holder("apple");
      await device(extra.passId, `t-many-${i}`);
    }
    await pool.query(`DELETE FROM wallet_operations`);
    await createWalletOperation(actor, "many-2", "refresh");
    expect(await processWalletOperations()).toBe(25);
    expect(await processWalletOperations()).toBe(2);
  });
});
