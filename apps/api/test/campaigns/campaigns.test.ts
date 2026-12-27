import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { closeOld, scoped, setup } from "../edition-fixtures.js";
import {
  asUser,
  createUserWithCapabilities,
  expectIdempotentReplay,
  useTestApp,
} from "../helpers.js";

const getApp = useTestApp();

const createEditor = () =>
  createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_READ, CAPABILITIES.CAMPAIGNS_WRITE]);

type Method = "GET" | "POST" | "PATCH";

async function call(
  headers: Record<string, string>,
  method: Method,
  path = "",
  payload?: Record<string, unknown>,
) {
  const app = await getApp();
  return app.inject({
    method,
    url: `/api/campaigns${path}`,
    headers,
    ...(payload ? { payload } : {}),
  });
}

async function createCampaign(headers: Record<string, string>, name = "Applications open") {
  const res = await call(headers, "POST", "", { name, objective: "Reach new hackers" });
  expect(res.statusCode).toBe(201);
  return res.json() as { id: number; updatedAt: string };
}

async function auditRows(id: number) {
  const { rows } = await pool.query(
    `SELECT actor_id, action, before, after, changed_fields FROM audit_log
      WHERE entity_type = 'campaign' AND entity_id = $1 ORDER BY id`,
    [String(id)],
  );
  return rows;
}

const reason = (res: { json: () => { error: { details?: { code?: string } } } }) =>
  res.json().error.details?.code;

describe("campaigns (H53, #1420)", () => {
  it("creates, reads and edits a campaign, auditing field names but no text", async () => {
    const editor = await createEditor();
    const headers = asUser(editor);
    const created = await call(headers, "POST", "", { name: "  Applications open  " });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toEqual({
      id: expect.any(Number),
      name: "Applications open",
      objective: null,
      status: "active",
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
    const { id } = created.json();
    expect((await call(headers, "GET", `/${id}`)).json()).toEqual(created.json());

    const edited = await call(headers, "PATCH", `/${id}`, { objective: "Reach new hackers" });
    expect(edited.statusCode).toBe(200);
    expect(edited.json()).toMatchObject({
      name: "Applications open",
      objective: "Reach new hackers",
    });
    const cleared = await call(headers, "PATCH", `/${id}`, { name: "Renamed", objective: " " });
    expect(cleared.json()).toMatchObject({ name: "Renamed", objective: null });

    expect(await auditRows(id)).toEqual([
      {
        actor_id: editor,
        action: "created",
        before: null,
        after: { status: "active" },
        changed_fields: ["status"],
      },
      {
        actor_id: editor,
        action: "updated",
        before: null,
        after: null,
        changed_fields: ["objective"],
      },
      {
        actor_id: editor,
        action: "updated",
        before: null,
        after: null,
        changed_fields: ["name", "objective"],
      },
    ]);
  });

  it("neither writes nor audits an edit that changes nothing", async () => {
    const headers = asUser(await createEditor());
    const { id, updatedAt } = await createCampaign(headers);
    const same = await call(headers, "PATCH", `/${id}`, { name: "Applications open" });
    expect(same.statusCode).toBe(200);
    expect(same.json().updatedAt).toBe(updatedAt);
    expect(await auditRows(id)).toHaveLength(1);
  });

  it.each([
    ["a blank name", { name: "   " }],
    ["a name over the limit", { name: "x".repeat(121) }],
    ["a name with a line break", { name: "One\nTwo" }],
    ["an objective over the limit", { name: "Ok", objective: "x".repeat(2001) }],
    ["a null character", { name: "Ok", objective: "a\0b" }],
    ["a status", { name: "Ok", status: "archived" }],
  ])("rejects %s", async (_case, payload) => {
    const headers = asUser(await createEditor());
    const { id } = await createCampaign(headers);
    expect((await call(headers, "POST", "", payload)).statusCode).toBe(400);
    expect((await call(headers, "PATCH", `/${id}`, payload)).statusCode).toBe(400);
  });

  it("rejects an empty edit and an id out of range", async () => {
    const headers = asUser(await createEditor());
    const { id } = await createCampaign(headers);
    expect((await call(headers, "PATCH", `/${id}`, {})).statusCode).toBe(400);
    expect((await call(headers, "GET", "/99999999999")).statusCode).toBe(400);
    const missing = await call(headers, "GET", `/${id + 1}`);
    expect(missing.statusCode).toBe(404);
    expect(reason(missing)).toBe("campaign_not_found");
  });

  it("needs the exact capability for reading and for each mutation", async () => {
    const { id } = await createCampaign(asUser(await createEditor()));
    const reader = asUser(await createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_READ]));
    const writer = asUser(await createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_WRITE]));
    const other = asUser(await createUserWithCapabilities([CAPABILITIES.ANNOUNCEMENTS_MANAGE]));
    const reads = ["", `/${id}`];
    const writes: [Method, string, Record<string, unknown>?][] = [
      ["POST", "", { name: "Another" }],
      ["PATCH", `/${id}`, { name: "Another" }],
      ["POST", `/${id}/archive`],
      ["POST", `/${id}/restore`],
    ];
    for (const path of reads) {
      expect((await call({}, "GET", path)).statusCode).toBe(401);
      expect((await call(reader, "GET", path)).statusCode).toBe(200);
      expect((await call(writer, "GET", path)).statusCode).toBe(403);
      expect((await call(other, "GET", path)).statusCode).toBe(403);
    }
    for (const [method, path, payload] of writes) {
      expect((await call({}, method, path, payload)).statusCode).toBe(401);
      expect((await call(reader, method, path, payload)).statusCode).toBe(403);
      expect((await call(other, method, path, payload)).statusCode).toBe(403);
    }
    expect(await auditRows(id)).toHaveLength(1);
  });

  it("pages in a stable order with a total, filtered by status", async () => {
    const headers = asUser(await createEditor());
    const ids: number[] = [];
    for (const name of ["One", "Two", "Three"]) {
      ids.push((await createCampaign(headers, name)).id);
    }
    // Same instant: only the id can break the tie.
    await pool.query("UPDATE campaigns SET created_at = '2026-12-01T10:00:00Z'");
    await call(headers, "POST", `/${ids[0]}/archive`);

    const page = async (query: string) => {
      const body = (await call(headers, "GET", query)).json();
      return { ids: body.items.map((item: { id: number }) => item.id), total: body.total };
    };
    expect(await page("")).toEqual({ ids: [ids[2], ids[1], ids[0]], total: 3 });
    expect(await page("?limit=2")).toEqual({ ids: [ids[2], ids[1]], total: 3 });
    expect(await page("?limit=2&offset=2")).toEqual({ ids: [ids[0]], total: 3 });
    expect(await page("?status=active")).toEqual({ ids: [ids[2], ids[1]], total: 2 });
    expect(await page("?status=archived")).toEqual({ ids: [ids[0]], total: 1 });
    expect((await call(headers, "GET", "?limit=201")).statusCode).toBe(400);
  });

  it("creates one campaign for a retried request", async () => {
    const editor = await createEditor();
    await expectIdempotentReplay(
      await getApp(),
      editor,
      { method: "POST", url: "/api/campaigns", key: "campaign-1", payload: { name: "Once" } },
      201,
      { entityType: "campaign", entityId: (body) => body.id as number, action: "created" },
    );
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM campaigns");
    expect(rows[0].n).toBe(1);
  });

  it("makes an archived campaign read-only until it is restored", async () => {
    const headers = asUser(await createEditor());
    const { id } = await createCampaign(headers);
    const archived = await call(headers, "POST", `/${id}/archive`);
    expect(archived.json()).toMatchObject({ status: "archived", objective: "Reach new hackers" });
    const refused = await call(headers, "PATCH", `/${id}`, { name: "Late edit" });
    expect(refused.statusCode).toBe(409);
    expect(reason(refused)).toBe("campaign_archived");

    expect((await call(headers, "POST", `/${id}/restore`)).json().status).toBe("active");
    expect((await call(headers, "PATCH", `/${id}`, { name: "Late edit" })).statusCode).toBe(200);
    expect((await auditRows(id)).slice(1, 3)).toMatchObject([
      { action: "archived", before: { status: "active" }, after: { status: "archived" } },
      { action: "restored", before: { status: "archived" }, after: { status: "active" } },
    ]);
  });

  it("archives once when several people do it together", async () => {
    const headers = asUser(await createEditor());
    const { id } = await createCampaign(headers);
    const results = await Promise.all(
      Array.from({ length: 5 }, () => call(headers, "POST", `/${id}/archive`)),
    );
    expect(results.map((res) => res.statusCode)).toEqual([200, 200, 200, 200, 200]);
    expect((await auditRows(id)).map((row) => row.action)).toEqual(["created", "archived"]);
  });

  it("keeps both of two simultaneous edits to different fields", async () => {
    const headers = asUser(await createEditor());
    const { id } = await createCampaign(headers);
    const holder = await pool.connect();
    try {
      await holder.query("BEGIN");
      await holder.query("SELECT 1 FROM campaigns WHERE id = $1 FOR UPDATE", [id]);
      const edits = Promise.all([
        call(headers, "PATCH", `/${id}`, { name: "New name" }),
        call(headers, "PATCH", `/${id}`, { objective: "New objective" }),
      ]);
      await expect
        .poll(async () => {
          const { rows } = await pool.query(
            `SELECT count(*)::int AS n FROM pg_stat_activity
              WHERE datname = current_database() AND wait_event_type = 'Lock'
                AND query LIKE '%campaigns c%'`,
          );
          return rows[0].n;
        })
        .toBe(2);
      await holder.query("COMMIT");
      for (const res of await edits) expect(res.statusCode).toBe(200);
    } finally {
      holder.release();
    }
    expect((await call(headers, "GET", `/${id}`)).json()).toMatchObject({
      name: "New name",
      objective: "New objective",
    });
  });
});

describe("campaigns across editions (H53, #1420)", () => {
  it("lists, reads and changes only the viewed edition's campaigns", async () => {
    const { admin } = await setup();
    const { id } = await createCampaign(scoped(admin, "e2"));
    const here = scoped(admin);
    expect((await call(here, "GET")).json()).toEqual({ items: [], total: 0 });
    const attempts = [
      await call(here, "GET", `/${id}`),
      await call(here, "PATCH", `/${id}`, { name: "Taken" }),
      await call(here, "POST", `/${id}/archive`),
      await call(here, "POST", `/${id}/restore`),
    ];
    for (const res of attempts) {
      expect(res.statusCode).toBe(404);
      expect(reason(res)).toBe("campaign_not_found");
    }
    expect((await call(scoped(admin, "e2"), "GET")).json().total).toBe(1);
  });

  it("keeps a closed edition's campaigns readable and frozen", async () => {
    await setup();
    const editor = await createEditor();
    await pool.query("UPDATE user_roles SET event_key = 'old' WHERE user_id = $1", [editor]);
    const old = scoped(editor, "old");
    const { id } = await createCampaign(old);
    await closeOld();

    const read = await call(old, "GET", `/${id}`);
    expect(read.statusCode).toBe(200);
    expect(read.json().status).toBe("active");
    const writes = [
      await call(old, "POST", "", { name: "Too late" }),
      await call(old, "PATCH", `/${id}`, { name: "Too late" }),
      await call(old, "POST", `/${id}/archive`),
    ];
    for (const res of writes) {
      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe("edition_closed");
    }
    await expect(pool.query("DELETE FROM campaigns WHERE id = $1", [id])).rejects.toMatchObject({
      code: "HKE01",
    });
  });
});

describe("campaigns and people (H54, #1420)", () => {
  it("keeps review accounts and organizers out of each other's campaigns", async () => {
    const editor = await createEditor();
    const reviewer = await createEditor();
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [reviewer]);
    const real = await createCampaign(asUser(editor), "Real");
    const synthetic = await createCampaign(asUser(reviewer), "Synthetic");

    for (const [caller, own, foreign] of [
      [editor, real, synthetic],
      [reviewer, synthetic, real],
    ] as const) {
      const list = (await call(asUser(caller), "GET")).json();
      expect(list.items.map((item: { id: number }) => item.id)).toEqual([own.id]);
      expect(list.total).toBe(1);
      expect((await call(asUser(caller), "GET", `/${foreign.id}`)).statusCode).toBe(404);
      expect((await call(asUser(caller), "POST", `/${foreign.id}/archive`)).statusCode).toBe(404);
    }
  });

  it("keeps an organizer's campaign after their account is removed, and deletes a review account's", async () => {
    const { runAccountRemoval } = await import("../../src/modules/account-removal/removal.js");
    const admin = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    const editor = await createEditor();
    const reviewer = await createEditor();
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [reviewer]);
    const { id } = await createCampaign(asUser(editor), "Survives");
    await createCampaign(asUser(reviewer), "Synthetic");

    for (const targetId of [editor, reviewer]) {
      await runAccountRemoval({ targetId, actorId: admin, source: "admin" });
    }
    const { rows } = await pool.query("SELECT id, created_by FROM campaigns");
    expect(rows).toEqual([{ id, created_by: null }]);
    expect((await call(asUser(admin), "GET", `/${id}`)).json().name).toBe("Survives");
  });
});
