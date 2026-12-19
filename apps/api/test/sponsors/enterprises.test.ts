import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

/** H43-H45: enterprise management, owner-limited edits, logo presign, reveal. */

const getApp = useTestApp();

async function linkSponsor(userId: number, enterpriseId: number): Promise<void> {
  await pool.query(`INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2)`, [
    enterpriseId,
    userId,
  ]);
}

describe("enterprise management (H43-H45)", () => {
  it("admin creates an enterprise; sponsor rep edits only their profile", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);

    const created = await a.inject({
      method: "POST",
      url: "/api/enterprises",
      headers: asUser(admin),
      payload: { name: "Acme", website: "https://acme.test", visibility: "hidden" },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).not.toHaveProperty("tier_id");
    const entId = created.json().id;

    const owner = await createUser();
    await linkSponsor(owner, entId);

    // Owner may edit description/website/logo…
    const ok = await a.inject({
      method: "PATCH",
      url: `/api/enterprises/${entId}`,
      headers: asUser(owner),
      payload: { description: "We build things", website: "https://acme.example" },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().description).toBe("We build things");

    // …but not org-controlled reveal fields.
    const denied = await a.inject({
      method: "PATCH",
      url: `/api/enterprises/${entId}`,
      headers: asUser(owner),
      payload: { visibility: "visible" },
    });
    expect(denied.statusCode).toBe(403);

    const mine = await a.inject({
      method: "GET",
      url: "/api/enterprises/mine",
      headers: asUser(owner),
    });
    expect(mine.json().enterprises.map((e: { id: number }) => e.id)).toEqual([entId]);
  });

  it("lets schedule managers list enterprises for the company picker (H48)", async () => {
    const a = await getApp();
    const editor = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    const plain = await createUser();
    expect(
      (await a.inject({ method: "GET", url: "/api/enterprises", headers: asUser(editor) }))
        .statusCode,
    ).toBe(200);
    expect(
      (await a.inject({ method: "GET", url: "/api/enterprises", headers: asUser(plain) }))
        .statusCode,
    ).toBe(403);
  });

  it("requires an exact enterprise relationship and preserves wildcard access", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const first = await a.inject({
      method: "POST",
      url: "/api/enterprises",
      headers: asUser(admin),
      payload: { name: "First contextual" },
    });
    const second = await a.inject({
      method: "POST",
      url: "/api/enterprises",
      headers: asUser(admin),
      payload: { name: "Second contextual" },
    });
    const owner = await createUser();
    await linkSponsor(owner, first.json().id);

    expect(
      (await a.inject({ method: "GET", url: `/api/enterprises/${first.json().id}` })).statusCode,
    ).toBe(401);
    expect(
      (
        await a.inject({
          method: "PATCH",
          url: `/api/enterprises/${second.json().id}`,
          headers: asUser(owner),
          payload: { description: "foreign" },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await a.inject({
          method: "PATCH",
          url: `/api/enterprises/${first.json().id}`,
          headers: asUser(owner),
          payload: { description: "owned" },
        })
      ).statusCode,
    ).toBe(200);

    const wildcard = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    expect(
      (
        await a.inject({
          method: "PATCH",
          url: `/api/enterprises/${second.json().id}`,
          headers: asUser(wildcard),
          payload: { description: "global" },
        })
      ).statusCode,
    ).toBe(200);
  });

  it("returns both logo variants, falling back to the standard logo", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const original = "https://cdn.example/logo.png";
    const negative = "https://cdn.example/logo-negative.png";

    const created = await a.inject({
      method: "POST",
      url: "/api/enterprises",
      headers: asUser(admin),
      payload: { name: "Logo variants", logoUrl: original },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ logo_url: original, logo_negative_url: original });

    const updated = await a.inject({
      method: "PATCH",
      url: `/api/enterprises/${created.json().id}`,
      headers: asUser(admin),
      payload: { logoNegativeUrl: negative },
    });
    expect(updated.statusCode).toBe(200);

    const listed = await a.inject({
      method: "GET",
      url: "/api/enterprises",
      headers: asUser(admin),
    });
    expect(listed.statusCode).toBe(200);
    expect(listed.json().enterprises).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ logo_url: original, logo_negative_url: negative }),
      ]),
    );
  });

  it("admin controls visibility, and the public reveal honors priority", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);

    const mk = async (
      name: string,
      priority: number,
      visibility: string,
      availableFrom: string | null,
    ) => {
      const res = await a.inject({
        method: "POST",
        url: "/api/enterprises",
        headers: asUser(admin),
        payload: { name, priority, visibility, availableFrom },
      });
      return res.json().id;
    };

    await mk("Zeta Primary", 1, "visible", new Date(Date.now() - 3600_000).toISOString());
    await mk("Alpha Second", 2, "visible", null);
    await mk("Hidden", 1, "hidden", null);
    await mk("Future", 1, "visible", new Date(Date.now() + 3600_000).toISOString());

    const pub = await a.inject({ method: "GET", url: "/api/public/sponsors" });
    expect(pub.statusCode).toBe(200);
    // Visible rows are public immediately; reveal time is only a trigger.
    expect(pub.json().items.map((s: { name: string }) => s.name)).toEqual([
      "Zeta Primary",
      "Future",
      "Alpha Second",
    ]);
  });

  it("public list returns everything and filters by kind", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const mk = async (name: string, priority: number, kind?: string) =>
      a.inject({
        method: "POST",
        url: "/api/enterprises",
        headers: asUser(admin),
        payload: { name, priority, visibility: "visible", ...(kind ? { kind } : {}) },
      });

    expect((await mk("Main", 1)).json().kind).toBe("sponsor");
    await mk("Minor", 3);
    await mk("Entity B", 1, "collaborator");
    await mk("Entity A", 4, "collaborator");

    const names = async (url: string) =>
      (await a.inject({ method: "GET", url })).json().items.map((s: { name: string }) => s.name);
    // Priority is the only tier key; ties keep creation order.
    expect(await names("/api/public/sponsors")).toEqual(["Main", "Entity B", "Minor", "Entity A"]);
    expect(await names("/api/public/sponsors?kind=sponsor")).toEqual(["Main", "Minor"]);
    expect(await names("/api/public/sponsors?kind=collaborator")).toEqual(["Entity B", "Entity A"]);

    const bad = await a.inject({ method: "GET", url: "/api/public/sponsors?kind=other" });
    expect(bad.statusCode).toBe(400);
  });

  it("reorders within one priority group and rejects mixed groups", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const mk = async (name: string, priority: number) =>
      (
        await a.inject({
          method: "POST",
          url: "/api/enterprises",
          headers: asUser(admin),
          payload: { name, priority, visibility: "visible" },
        })
      ).json().id as number;
    const alpha = await mk("Alpha", 2);
    const beta = await mk("Beta", 2);
    const top = await mk("Top", 1);

    const reorder = (ids: number[]) =>
      a.inject({
        method: "POST",
        url: "/api/enterprises/reorder",
        headers: { ...asUser(admin), "idempotency-key": `reorder-${ids.join("-")}` },
        payload: { ids },
      });
    expect((await reorder([beta, alpha])).statusCode).toBe(200);
    expect((await reorder([beta, alpha])).statusCode).toBe(200);
    const audit = await pool.query(
      "SELECT 1 FROM audit_log WHERE entity_type = 'enterprise' AND action = 'reordered'",
    );
    expect(audit.rowCount).toBe(1);
    expect((await reorder([alpha, beta, alpha])).statusCode).toBe(400);
    expect((await reorder([alpha, top])).statusCode).toBe(409);

    const pub = await a.inject({ method: "GET", url: "/api/public/sponsors" });
    expect(pub.json().items.map((s: { name: string }) => s.name)).toEqual(["Top", "Beta", "Alpha"]);

    // Dropping Top into tier 2 between Beta and Alpha moves it there.
    const moved = await a.inject({
      method: "POST",
      url: "/api/enterprises/reorder",
      headers: { ...asUser(admin), "idempotency-key": "reorder-move" },
      payload: { ids: [beta, top, alpha], priority: 2 },
    });
    expect(moved.statusCode).toBe(200);
    const after = await a.inject({ method: "GET", url: "/api/public/sponsors" });
    expect(
      after.json().items.map((s: { name: string; priority: number }) => [s.name, s.priority]),
    ).toEqual([
      ["Beta", 2],
      ["Top", 2],
      ["Alpha", 2],
    ]);
  });

  it("scheduled visibility worker flips due hidden enterprises and leaves future triggers hidden", async () => {
    const make = async (name: string) =>
      (
        await pool.query(
          `INSERT INTO enterprises (name, visibility) VALUES ($1, 'hidden') RETURNING id`,
          [name],
        )
      ).rows[0].id as number;
    const due = await make("Due Enterprise");
    const future = await make("Future Enterprise");
    const alreadyVisible = await make("Visible Enterprise");
    await pool.query(
      `UPDATE enterprises
          SET visibility = CASE WHEN id = $3 THEN 'visible' ELSE 'hidden' END,
              available_from = CASE
                WHEN id = $1 THEN now() - interval '1 minute'
                WHEN id = $2 THEN now() + interval '1 hour'
                WHEN id = $3 THEN now() + interval '1 hour'
              END
        WHERE id = ANY($4::int[])`,
      [due, future, alreadyVisible, [due, future, alreadyVisible]],
    );

    const { runScheduledVisibilityPublisherOnce } = await import(
      "../../src/modules/challenges/visibility-publisher.js"
    );
    const result = await runScheduledVisibilityPublisherOnce();
    expect(result.enterprises).toEqual([due]);

    const { rows } = await pool.query(
      `SELECT id, visibility FROM enterprises WHERE id = ANY($1::int[]) ORDER BY id`,
      [[due, future, alreadyVisible]],
    );
    expect(Object.fromEntries(rows.map((r) => [Number(r.id), r.visibility]))).toEqual({
      [due]: "visible",
      [future]: "hidden",
      [alreadyVisible]: "visible",
    });
  });

  it("logo upload (multipart) requires enterprise edit access", async () => {
    // The bytes go straight to the object store (putObject → MinIO), so the
    // happy path is an integration concern. Here we assert the access guard,
    // which runs before the file is read: an outsider is refused (403).
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const created = await a.inject({
      method: "POST",
      url: "/api/enterprises",
      headers: asUser(admin),
      payload: { name: "LogoCo" },
    });
    const entId = created.json().id;

    const outsider = await createUserWithCapabilities([]);
    const res = await a.inject({
      method: "POST",
      url: `/api/enterprises/${entId}/logo`,
      headers: asUser(outsider),
    });
    expect(res.statusCode).toBe(403);
  });

  it("rejects duplicate enterprise names", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const payload = { name: "Dupe" };
    const first = await a.inject({
      method: "POST",
      url: "/api/enterprises",
      headers: asUser(admin),
      payload,
    });
    expect(first.statusCode).toBe(201);
    const second = await a.inject({
      method: "POST",
      url: "/api/enterprises",
      headers: asUser(admin),
      payload,
    });
    expect(second.statusCode).toBe(409);
  });
});

describe("enterprise membership (M4)", () => {
  async function makeEnterprise(adminId: number, name = "MemberCo"): Promise<number> {
    const a = await getApp();
    const res = await a.inject({
      method: "POST",
      url: "/api/enterprises",
      headers: asUser(adminId),
      payload: { name },
    });
    return res.json().id;
  }

  it("admin adds, lists and removes affiliated users; duplicates 409", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const entId = await makeEnterprise(admin);
    const member = await createUserWithCapabilities([]);

    // add
    const add = await a.inject({
      method: "POST",
      url: `/api/enterprises/${entId}/members`,
      headers: asUser(admin),
      payload: { userId: member },
    });
    expect(add.statusCode).toBe(201);
    expect(add.json().userId).toBe(member);

    // duplicate → 409
    expect(
      (
        await a.inject({
          method: "POST",
          url: `/api/enterprises/${entId}/members`,
          headers: asUser(admin),
          payload: { userId: member },
        })
      ).statusCode,
    ).toBe(409);

    // list
    const list = await a.inject({
      method: "GET",
      url: `/api/enterprises/${entId}/members`,
      headers: asUser(admin),
    });
    expect(list.json().members).toHaveLength(1);
    expect(list.json().members[0].userId).toBe(member);

    // the user's own enterprises reflect the link
    const reader = await createUserWithCapabilities([CAPABILITIES.USERS_READ]);
    const mine = await a.inject({
      method: "GET",
      url: `/api/users/${member}/enterprises`,
      headers: asUser(reader),
    });
    expect(mine.json().enterprises).toHaveLength(1);

    // remove
    const del = await a.inject({
      method: "DELETE",
      url: `/api/enterprises/${entId}/members/${member}`,
      headers: asUser(admin),
    });
    expect(del.statusCode).toBe(200);
    expect(del.json().removed).toBe(true);
    const after = await a.inject({
      method: "GET",
      url: `/api/enterprises/${entId}/members`,
      headers: asUser(admin),
    });
    expect(after.json().members).toHaveLength(0);
  });

  it("lets a company's own people see all its members, and nobody else (H43, H46)", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const entId = await makeEnterprise(admin, "PeersCo");
    const otherId = await makeEnterprise(admin, "OtherCo");
    const rep = await createUser();
    const peer = await createUser();
    const outsider = await createUser();
    await linkSponsor(rep, entId);
    await linkSponsor(peer, entId);
    await linkSponsor(outsider, otherId);
    const url = `/api/enterprises/${entId}/members`;

    const list = await a.inject({ method: "GET", url, headers: asUser(rep) });
    expect(list.statusCode).toBe(200);
    const members = list.json().members;
    expect(members.map((m: { userId: number }) => m.userId).sort()).toEqual([rep, peer].sort());
    for (const member of members)
      expect(Object.keys(member).sort()).toEqual(["email", "name", "surname", "userId"]);

    for (const stranger of [outsider, await createUser()])
      expect((await a.inject({ method: "GET", url, headers: asUser(stranger) })).statusCode).toBe(
        403,
      );

    const add = await a.inject({
      method: "POST",
      url,
      headers: asUser(rep),
      payload: { userId: outsider },
    });
    expect(add.statusCode).toBe(403);
    const remove = await a.inject({
      method: "DELETE",
      url: `${url}/${peer}`,
      headers: asUser(rep),
    });
    expect(remove.statusCode).toBe(403);
  });

  it("keeps a member row that authors challenges as an unlinked anchor when removed (H43)", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const entId = await makeEnterprise(admin, "AnchorCo");
    const author = await createUser();
    const plain = await createUser();
    await linkSponsor(author, entId);
    await linkSponsor(plain, entId);
    const sponsor = await pool.query(
      `SELECT id FROM sponsors WHERE enterprise_id = $1 AND user_id = $2`,
      [entId, author],
    );
    await pool.query(`INSERT INTO challenges (author, title) VALUES ($1, 'Authored')`, [
      sponsor.rows[0].id,
    ]);

    for (const userId of [author, plain]) {
      const res = await a.inject({
        method: "DELETE",
        url: `/api/enterprises/${entId}/members/${userId}`,
        headers: asUser(admin),
      });
      expect(res.statusCode).toBe(200);
    }
    const rows = await pool.query(`SELECT id, user_id FROM sponsors WHERE enterprise_id = $1`, [
      entId,
    ]);
    expect(rows.rows).toEqual([{ id: sponsor.rows[0].id, user_id: null }]);

    const again = await a.inject({
      method: "DELETE",
      url: `/api/enterprises/${entId}/members/${author}`,
      headers: asUser(admin),
    });
    expect(again.statusCode).toBe(404);
  });

  it("requires SPONSORS_MANAGE to add members; 404 for unknown user/enterprise", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const entId = await makeEnterprise(admin, "GuardCo");
    const pleb = await createUserWithCapabilities([]);

    expect(
      (
        await a.inject({
          method: "POST",
          url: `/api/enterprises/${entId}/members`,
          headers: asUser(pleb),
          payload: { userId: pleb },
        })
      ).statusCode,
    ).toBe(403);

    expect(
      (
        await a.inject({
          method: "POST",
          url: `/api/enterprises/${entId}/members`,
          headers: asUser(admin),
          payload: { userId: 999999 },
        })
      ).statusCode,
    ).toBe(404);

    expect(
      (
        await a.inject({
          method: "DELETE",
          url: `/api/enterprises/${entId}/members/999999`,
          headers: asUser(admin),
        })
      ).statusCode,
    ).toBe(404);
  });

  it("admin bulk-reveals and hides enterprises from the list (H45)", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const make = async (name: string) =>
      (
        await a.inject({
          method: "POST",
          url: "/api/enterprises",
          headers: asUser(admin),
          payload: { name, visibility: "hidden" },
        })
      ).json().id as number;
    const one = await make("Bulk One");
    const two = await make("Bulk Two");

    const reveal = await a.inject({
      method: "POST",
      url: "/api/enterprises/visibility",
      headers: asUser(admin),
      payload: { ids: [one, two], visible: true },
    });
    expect(reveal.statusCode).toBe(200);
    expect(reveal.json().updated).toEqual(expect.arrayContaining([one, two]));

    const pub = await a.inject({ method: "GET", url: "/api/public/sponsors" });
    const names = pub.json().items.map((s: { name: string }) => s.name);
    expect(names).toEqual(expect.arrayContaining(["Bulk One", "Bulk Two"]));

    await a.inject({
      method: "POST",
      url: "/api/enterprises/visibility",
      headers: asUser(admin),
      payload: { ids: [one], visible: false },
    });
    const pubAfter = await a.inject({ method: "GET", url: "/api/public/sponsors" });
    const namesAfter = pubAfter.json().items.map((s: { name: string }) => s.name);
    expect(namesAfter).not.toContain("Bulk One");
    expect(namesAfter).toContain("Bulk Two");
  });

  it("bulk visibility changes clear a pending available_from (H45)", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const { rows } = await pool.query(
      `INSERT INTO enterprises (name, visibility, available_from)
       VALUES ('Trigger Hidden', 'hidden', now() - interval '1 minute'),
              ('Trigger Visible', 'visible', now() - interval '1 minute')
       RETURNING id, name`,
    );
    const idOf = (name: string) => rows.find((r) => r.name === name).id as number;

    for (const [name, visible] of [
      ["Trigger Hidden", true],
      ["Trigger Visible", false],
    ] as const) {
      const res = await a.inject({
        method: "POST",
        url: "/api/enterprises/visibility",
        headers: asUser(admin),
        payload: { ids: [idOf(name)], visible },
      });
      expect(res.statusCode).toBe(200);
    }
    const after = await pool.query(
      `SELECT name, visibility, available_from FROM enterprises WHERE id = ANY($1::int[])`,
      [rows.map((r) => r.id)],
    );
    expect(after.rows.every((r) => r.available_from === null)).toBe(true);

    const { runScheduledVisibilityPublisherOnce } = await import(
      "../../src/modules/challenges/visibility-publisher.js"
    );
    await runScheduledVisibilityPublisherOnce();
    const hidden = await pool.query(`SELECT visibility FROM enterprises WHERE id = $1`, [
      idOf("Trigger Visible"),
    ]);
    expect(hidden.rows[0].visibility).toBe("hidden");
  });

  it("keeps synthetic sponsor graphs scoped to synthetic operators", async () => {
    const a = await getApp();
    const realAdmin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const fixtureAdmin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const fixtureMember = await createUser();
    await pool.query(`UPDATE users SET is_test_account = true WHERE id IN ($1, $2)`, [
      fixtureAdmin,
      fixtureMember,
    ]);
    const enterprise = await pool.query(
      `INSERT INTO enterprises (name, visibility) VALUES ('Synthetic Sponsor', 'visible') RETURNING id`,
    );
    const enterpriseId = Number(enterprise.rows[0].id);
    await pool.query(`INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2), ($1, $3)`, [
      enterpriseId,
      fixtureAdmin,
      fixtureMember,
    ]);

    const realList = await a.inject({
      method: "GET",
      url: "/api/enterprises",
      headers: asUser(realAdmin),
    });
    expect(realList.statusCode).toBe(200);
    expect(realList.json().enterprises.map((row: { id: number }) => row.id)).not.toContain(
      enterpriseId,
    );

    const fixtureList = await a.inject({
      method: "GET",
      url: "/api/enterprises",
      headers: asUser(fixtureAdmin),
    });
    expect(fixtureList.statusCode).toBe(200);
    expect(fixtureList.json().enterprises.map((row: { id: number }) => row.id)).toContain(
      enterpriseId,
    );

    expect(
      (
        await a.inject({
          method: "GET",
          url: `/api/enterprises/${enterpriseId}`,
          headers: asUser(realAdmin),
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await a.inject({
          method: "GET",
          url: `/api/enterprises/${enterpriseId}`,
          headers: asUser(fixtureAdmin),
        })
      ).statusCode,
    ).toBe(200);

    const candidates = await a.inject({
      method: "GET",
      url: `/api/enterprises/${enterpriseId}/judge-candidates`,
      headers: asUser(realAdmin),
    });
    expect(candidates.statusCode).toBe(404);
    const fixtureCandidates = await a.inject({
      method: "GET",
      url: `/api/enterprises/${enterpriseId}/judge-candidates`,
      headers: asUser(fixtureAdmin),
    });
    expect(fixtureCandidates.statusCode).toBe(200);
    expect(fixtureCandidates.json().users.map((row: { id: number }) => row.id)).toContain(
      fixtureMember,
    );

    const publicSponsors = await a.inject({ method: "GET", url: "/api/public/sponsors" });
    expect(
      publicSponsors.json().items.map((row: { enterpriseId: number }) => row.enterpriseId),
    ).not.toContain(enterpriseId);
  });
});

describe("per-language company description (H44)", () => {
  it("stores translations, mirrors the fallback and serves them on the company page", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const created = await a.inject({
      method: "POST",
      url: "/api/enterprises",
      headers: asUser(admin),
      payload: {
        name: "Polyglot",
        visibility: "visible",
        descriptionI18n: { en: " We build ", es: "Construimos", gl: "" },
      },
    });
    expect(created.statusCode).toBe(201);
    const id = created.json().id;
    expect(created.json().description).toBe("We build");
    expect(created.json().description_i18n).toEqual({ en: "We build", es: "Construimos", gl: "" });

    // A sponsor representative may edit the translations; English empty falls back to Spanish.
    const owner = await createUser();
    await linkSponsor(owner, id);
    const patched = await a.inject({
      method: "PATCH",
      url: `/api/enterprises/${id}`,
      headers: asUser(owner),
      payload: { descriptionI18n: { en: "", es: "Hacemos cosas", gl: "Facemos cousas" } },
    });
    expect(patched.statusCode).toBe(200);
    expect(patched.json().description).toBe("Hacemos cosas");

    const page = await a.inject({
      method: "GET",
      url: `/api/enterprises/${id}/profile`,
      headers: asUser(await createUser()),
    });
    expect(page.statusCode).toBe(200);
    expect(page.json()).toMatchObject({
      description: "Hacemos cosas",
      descriptionTranslations: { es: "Hacemos cosas", gl: "Facemos cousas" },
    });
    expect(page.json().descriptionTranslations).not.toHaveProperty("en");

    // All languages empty clears both the translations and the fallback text.
    const cleared = await a.inject({
      method: "PATCH",
      url: `/api/enterprises/${id}`,
      headers: asUser(owner),
      payload: { descriptionI18n: { en: " ", es: "", gl: "" } },
    });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json()).toMatchObject({ description: null, description_i18n: null });
  });

  it("rejects a translation map missing a language", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const res = await a.inject({
      method: "POST",
      url: "/api/enterprises",
      headers: asUser(admin),
      payload: { name: "Half", descriptionI18n: { en: "Hi", es: "Hola" } },
    });
    expect(res.statusCode).toBe(400);
  });

  it("keeps a plain description readable as the fallback with no translations", async () => {
    const a = await getApp();
    const { rows } = await pool.query(
      `INSERT INTO enterprises (name, visibility, description) VALUES ('Legacy', 'visible', 'Old text') RETURNING id`,
    );
    const page = await a.inject({
      method: "GET",
      url: `/api/enterprises/${rows[0].id}/profile`,
      headers: asUser(await createUser()),
    });
    expect(page.json()).toMatchObject({ description: "Old text", descriptionTranslations: {} });
  });
});
