import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

const getApp = useTestApp();
const body = { location: "totebag", item: "Stickers", observations: "Two boxes" };
async function company(name: string, rep: number) {
  const { rows } = await pool.query(`INSERT INTO enterprises (name) VALUES ($1) RETURNING id`, [
    name,
  ]);
  await pool.query(`INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2)`, [
    rows[0].id,
    rep,
  ]);
  return Number(rows[0].id);
}

describe("sponsor merchandising (H72)", () => {
  it("replays a retried create without a second row or version", async () => {
    const app = await getApp();
    const rep = await createUser();
    const enterprise = await company("First", rep);
    const request = {
      method: "POST" as const,
      url: `/api/enterprises/${enterprise}/merch`,
      headers: { ...asUser(rep), "idempotency-key": "merch-create-1" },
      payload: body,
    };
    const first = await app.inject(request);
    const retry = await app.inject(request);
    expect(retry.statusCode).toBe(201);
    expect(retry.headers["idempotency-replayed"]).toBe("true");
    expect(retry.json()).toEqual(first.json());
    const { rows } = await pool.query(
      `SELECT (SELECT count(*)::int FROM sponsor_merch) AS items,
              (SELECT count(*)::int FROM sponsor_merch_versions) AS versions`,
    );
    expect(rows[0]).toEqual({ items: 1, versions: 1 });
  });

  it("restricts companies and retains audited versions for create, update and delete", async () => {
    const app = await getApp();
    const rep = await createUser();
    const other = await createUser();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const first = await company("First", rep);
    const second = await company("Second", other);
    const create = await app.inject({
      method: "POST",
      url: `/api/enterprises/${first}/merch`,
      headers: asUser(rep),
      payload: body,
    });
    expect(create.statusCode).toBe(201);
    const id = create.json().id;
    const foreign = await app.inject({
      method: "PATCH",
      url: `/api/enterprises/${first}/merch/${id}`,
      headers: asUser(other),
      payload: body,
    });
    expect(foreign.statusCode).toBe(403);
    const mismatch = await app.inject({
      method: "DELETE",
      url: `/api/enterprises/${second}/merch/${id}`,
      headers: asUser(other),
    });
    expect(mismatch.statusCode).toBe(404);
    const update = await app.inject({
      method: "PATCH",
      url: `/api/enterprises/${first}/merch/${id}`,
      headers: asUser(admin),
      payload: { ...body, location: "stand", item: "Pins" },
    });
    expect(update.statusCode).toBe(200);
    const otherList = await app.inject({
      method: "GET",
      url: "/api/sponsor-merch",
      headers: asUser(other),
    });
    expect(otherList.json().items).toEqual([]);
    const filtered = await app.inject({
      method: "GET",
      url: "/api/sponsor-merch?location=stand",
      headers: asUser(admin),
    });
    expect(filtered.json().items).toHaveLength(1);
    const deleted = await app.inject({
      method: "DELETE",
      url: `/api/enterprises/${first}/merch/${id}`,
      headers: asUser(rep),
    });
    expect(deleted.statusCode).toBe(200);
    const versions = await pool.query(
      `SELECT action, editor_id, snapshot FROM sponsor_merch_versions WHERE merch_id = $1 ORDER BY id`,
      [id],
    );
    expect(versions.rows.map((v) => v.action)).toEqual(["created", "updated", "deleted"]);
    expect(versions.rows.map((v) => v.editor_id)).toEqual([rep, admin, rep]);
    expect(versions.rows.map((v) => v.snapshot.item)).toEqual(["Stickers", "Pins", "Pins"]);
    const audits = await pool.query(
      `SELECT action, before, after FROM audit_log WHERE entity_type = 'sponsor_merch' AND entity_id = $1 ORDER BY id`,
      [String(id)],
    );
    expect(audits.rows.map((v) => v.action)).toEqual(["created", "updated", "deleted"]);
    expect(JSON.stringify(audits.rows)).not.toContain("Stickers");
    expect(JSON.stringify(audits.rows)).not.toContain("Two boxes");
  });
  it("lists companies by sponsor priority, then position, then creation", async () => {
    const app = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const unranked = await company("Unranked", await createUser());
    const later = await company("Later", await createUser());
    const top = await company("Top", await createUser());
    await pool.query(`UPDATE enterprises SET priority = 2 WHERE id = $1`, [later]);
    await pool.query(`UPDATE enterprises SET priority = 1 WHERE id = $1`, [top]);
    const listed = await app.inject({
      method: "GET",
      url: "/api/sponsor-merch",
      headers: asUser(admin),
    });
    expect(listed.json().enterprises.map((e: { id: number }) => e.id)).toEqual([
      top,
      later,
      unranked,
    ]);
  });

  it("records each concurrent edit in the order committed", async () => {
    const app = await getApp();
    const rep = await createUser();
    const enterprise = await company("Concurrent", rep);
    const created = await app.inject({
      method: "POST",
      url: `/api/enterprises/${enterprise}/merch`,
      headers: asUser(rep),
      payload: body,
    });
    const id = created.json().id;
    const responses = await Promise.all(
      ["Pins", "Bottles"].map((item) =>
        app.inject({
          method: "PATCH",
          url: `/api/enterprises/${enterprise}/merch/${id}`,
          headers: asUser(rep),
          payload: { ...body, item },
        }),
      ),
    );
    expect(responses.map((response) => response.statusCode)).toEqual([200, 200]);
    const versions = await pool.query(
      `SELECT snapshot FROM sponsor_merch_versions WHERE merch_id = $1 ORDER BY id`,
      [id],
    );
    expect(versions.rows).toHaveLength(3);
    expect(
      versions.rows
        .slice(1)
        .map((row) => row.snapshot.item)
        .sort(),
    ).toEqual(["Bottles", "Pins"]);
    const current = await pool.query(`SELECT item FROM sponsor_merch WHERE id = $1`, [id]);
    expect(versions.rows[2].snapshot.item).toBe(current.rows[0].item);
  });

  it("keeps concurrent edits of different fields, and moves a row only between owned companies", async () => {
    const app = await getApp();
    const rep = await createUser();
    const first = await company("Alpha", rep);
    const second = await company("Beta", rep);
    const foreign = await company("Gamma", await createUser());
    const created = await app.inject({
      method: "POST",
      url: `/api/enterprises/${first}/merch`,
      headers: asUser(rep),
      payload: body,
    });
    const url = `/api/enterprises/${first}/merch/${created.json().id}`;
    const patch = (payload: object) =>
      app.inject({ method: "PATCH", url, headers: asUser(rep), payload });

    await Promise.all([patch({ item: "Pins" }), patch({ location: "stand" })]);
    const merged = await pool.query(`SELECT item, location FROM sponsor_merch WHERE id = $1`, [
      created.json().id,
    ]);
    expect(merged.rows[0]).toEqual({ item: "Pins", location: "stand" });

    expect((await patch({ enterpriseId: foreign })).statusCode).toBe(403);
    const moved = await patch({ enterpriseId: second });
    expect(moved.statusCode).toBe(200);
    expect(moved.json().enterpriseId).toBe(second);
  });

  it("limits instructions to sponsor readers and managers, and rejects closed-edition writes", async () => {
    const app = await getApp();
    const rep = await createUser();
    const outsider = await createUser();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const enterprise = await company("First", rep);
    const instructions = {
      body: { en: "Deliver Friday", es: "Entregar el viernes", gl: "Entregar o venres" },
    };
    expect(
      (await app.inject({ method: "GET", url: "/api/sponsor-merch", headers: asUser(outsider) }))
        .statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: "PUT",
          url: "/api/sponsor-pages/merch",
          headers: asUser(rep),
          payload: instructions,
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: "PUT",
          url: "/api/sponsor-pages/merch",
          headers: asUser(admin),
          payload: instructions,
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: "GET",
          url: "/api/sponsor-pages/merch",
          headers: asUser(rep),
        })
      ).json(),
    ).toEqual({ ...instructions, shared: false, dueDate: null });
    await pool.query(
      `UPDATE editions SET status = 'closed', closed_at = now() WHERE event_key = 'default'`,
    );
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/api/enterprises/${enterprise}/merch`,
          headers: asUser(rep),
          payload: body,
        })
      ).statusCode,
    ).toBe(409);
    expect(
      (
        await app.inject({
          method: "PUT",
          url: "/api/sponsor-pages/merch",
          headers: asUser(admin),
          payload: instructions,
        })
      ).statusCode,
    ).toBe(409);
  });
  it("separates editions and removes the editor identity during erasure", async () => {
    const app = await getApp();
    const admin = await createUserWithCapabilities(["*"]);
    const rep = await createUser();
    const first = await company("First", rep);
    await pool.query(
      `INSERT INTO editions (event_key, name, status) VALUES ('future', 'Future', 'active')`,
    );
    const second = await pool.query(
      `INSERT INTO enterprises (name, event_key) VALUES ('Future company', 'future') RETURNING id`,
    );
    await pool.query(`INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2)`, [
      second.rows[0].id,
      rep,
    ]);
    const created = await app.inject({
      method: "POST",
      url: `/api/enterprises/${first}/merch`,
      headers: asUser(rep),
      payload: body,
    });
    expect(created.statusCode).toBe(201);
    const future = await app.inject({
      method: "GET",
      url: "/api/sponsor-merch",
      headers: { ...asUser(rep), "x-edition": "future" },
    });
    expect(future.statusCode).toBe(200);
    expect(future.json().items).toEqual([]);
    expect(future.json().enterprises.map((e: { name: string }) => e.name)).toEqual([
      "Future company",
    ]);
    const request = await app.inject({
      method: "POST",
      url: "/api/exports/requests",
      headers: asUser(admin),
      payload: { subjectUserId: rep, type: "deletion" },
    });
    expect(request.statusCode).toBe(201);
    await pool.query(
      `UPDATE editions SET status = 'closed', closed_at = now() WHERE event_key = 'default'`,
    );
    const { processDataSubjectRequest } = await import("../../src/modules/exports/worker.js");
    await processDataSubjectRequest(request.json().id);
    const versions = await pool.query(
      `SELECT editor_id, snapshot FROM sponsor_merch_versions WHERE merch_id = $1`,
      [created.json().id],
    );
    expect(versions.rows).toHaveLength(1);
    expect(versions.rows[0].editor_id).toBeNull();
    expect(versions.rows[0].snapshot.item).toBe("Stickers");
  });

  it("does not offer to restore a row that now belongs to another company (H74)", async () => {
    const app = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const first = await company("First", await createUser());
    const second = await company("Second", await createUser());
    const created = await app.inject({
      method: "POST",
      url: `/api/enterprises/${first}/merch`,
      headers: asUser(admin),
      payload: body,
    });
    const id = created.json().id;
    await app.inject({
      method: "PATCH",
      url: `/api/enterprises/${first}/merch/${id}`,
      headers: asUser(admin),
      payload: { enterpriseId: second },
    });
    const listed = await app.inject({
      method: "GET",
      url: `/api/sponsor-merch/versions?enterpriseId=${first}`,
      headers: asUser(admin),
    });
    expect(listed.json().versions).toMatchObject([{ restorable: false }]);
    const restored = await app.inject({
      method: "POST",
      url: `/api/enterprises/${first}/merch/${id}/versions/${listed.json().versions[0].id}/restore`,
      headers: asUser(admin),
    });
    expect(restored.statusCode).toBe(404);
  });

  it("lists a company's own history and restores edited and deleted rows", async () => {
    const app = await getApp();
    const rep = await createUser();
    const other = await createUser();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const first = await company("First", rep);
    const second = await company("Second", other);
    const url = `/api/enterprises/${first}/merch`;
    const created = await app.inject({
      method: "POST",
      url,
      headers: asUser(rep),
      payload: body,
    });
    const id = created.json().id;
    await app.inject({
      method: "PATCH",
      url: `${url}/${id}`,
      headers: asUser(rep),
      payload: { ...body, item: "Pins" },
    });
    const history = async (user: number, query = "") =>
      (
        await app.inject({
          method: "GET",
          url: `/api/sponsor-merch/versions${query}`,
          headers: asUser(user),
        })
      ).json();
    const listed = await history(rep);
    expect(listed.total).toBe(2);
    expect(listed.versions.map((v: { action: string }) => v.action)).toEqual([
      "updated",
      "created",
    ]);
    expect(listed.versions[0]).toMatchObject({
      merchId: id,
      enterpriseId: first,
      restorable: false,
      snapshot: { item: "Pins" },
      previousSnapshot: { item: "Stickers" },
    });
    expect(listed.versions[1]).toMatchObject({ restorable: true, previousSnapshot: null });
    expect((await history(rep, "?limit=1&offset=1")).versions[0].action).toBe("created");
    expect((await history(other)).versions).toEqual([]);
    expect((await history(admin)).total).toBe(2);

    const original = listed.versions[1].id;
    const current = listed.versions[0].id;
    const restore = (user: number, version: number, enterprise = first, key?: string) =>
      app.inject({
        method: "POST",
        url: `/api/enterprises/${enterprise}/merch/${id}/versions/${version}/restore`,
        headers: { ...asUser(user), ...(key ? { "idempotency-key": key } : {}) },
      });
    expect((await restore(other, original)).statusCode).toBe(403);
    expect((await restore(other, original, second)).statusCode).toBe(404);
    expect((await restore(rep, 999_999)).statusCode).toBe(404);
    const unchanged = await restore(rep, current);
    expect(unchanged.statusCode).toBe(409);
    expect(unchanged.json().error.details.code).toBe("version_matches_current");

    const edited = await restore(rep, original);
    expect(edited.statusCode).toBe(200);
    expect(edited.json()).toMatchObject({ id, item: "Stickers" });

    await app.inject({ method: "DELETE", url: `${url}/${id}`, headers: asUser(rep) });
    const results = await Promise.all([restore(rep, original), restore(rep, original)]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    const rows = await pool.query(`SELECT id, item, created_at FROM sponsor_merch`);
    expect(rows.rows).toMatchObject([{ id, item: "Stickers" }]);
    expect(rows.rows[0].created_at.toISOString()).toBe(created.json().createdAt);
    const versions = await pool.query(
      `SELECT action FROM sponsor_merch_versions WHERE merch_id = $1 ORDER BY id`,
      [id],
    );
    expect(versions.rows.map((v) => v.action)).toEqual([
      "created",
      "updated",
      "updated",
      "deleted",
      "created",
    ]);

    await app.inject({ method: "DELETE", url: `${url}/${id}`, headers: asUser(rep) });
    const replayed = [
      await restore(rep, original, first, "merch-restore"),
      await restore(rep, original, first, "merch-restore"),
    ];
    expect(replayed.map((r) => r.statusCode)).toEqual([200, 200]);
    expect(replayed[1]?.headers["idempotency-replayed"]).toBe("true");
    const audits = await pool.query(
      `SELECT actor_id FROM audit_log WHERE entity_type = 'sponsor_merch' AND action = 'restored'`,
    );
    expect(audits.rows).toEqual([{ actor_id: rep }, { actor_id: rep }, { actor_id: rep }]);
  });
});
