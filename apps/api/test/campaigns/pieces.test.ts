import "./env.js";
import type { CampaignPieceDetail } from "@hackos/shared/campaigns";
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
import {
  auditRows,
  campaignRequests,
  createEditor,
  type Method,
  reason,
  whileCampaignIsLocked,
} from "./fixtures.js";

const getApp = useTestApp();
const { call, createCampaign } = campaignRequests(getApp);

type Headers = Record<string, string>;

const spanish = (title: string) => ({ es: { fields: { title }, images: {} } });

const newPiece = (name = "Launch post") => ({
  name,
  template: { id: "announcement", version: 2 },
  content: spanish("Inscripciones abiertas"),
});

async function createPiece(headers: Headers, campaignId: number, name?: string) {
  const res = await call(headers, "POST", `/${campaignId}/pieces`, newPiece(name));
  expect(res.statusCode).toBe(201);
  return res.json() as CampaignPieceDetail;
}

async function editorWithPiece() {
  const editor = await createEditor();
  const headers = asUser(editor);
  const campaign = await createCampaign(headers);
  const piece = await createPiece(headers, campaign.id);
  return { editor, headers, campaign, piece, path: `/${campaign.id}/pieces/${piece.id}` };
}

const save = (
  headers: Headers,
  path: string,
  basedOn: number,
  content: Record<string, unknown>,
  templateVersion = 2,
) => call(headers, "POST", `${path}/versions`, { basedOn, templateVersion, content });

const rename = (headers: Headers, path: string, name: string) =>
  call(headers, "PATCH", path, { name });

async function storedVersions(pieceId: number): Promise<number[]> {
  const { rows } = await pool.query<{ number: number }>(
    "SELECT number FROM campaign_piece_versions WHERE piece_id = $1 ORDER BY number",
    [pieceId],
  );
  return rows.map((row) => row.number);
}

describe("campaign pieces (H53, #1420)", () => {
  it("creates a piece with its first version and says what each language is missing", async () => {
    const editor = await createEditor();
    await pool.query("UPDATE users SET name = 'Noa', surname = 'Example' WHERE id = $1", [editor]);
    const headers = asUser(editor);
    const { id } = await createCampaign(headers);
    const res = await call(headers, "POST", `/${id}/pieces`, {
      name: " Launch post ",
      template: { id: "sponsor", version: 3 },
      content: {
        gl: { fields: { headline: "Benvida", note: "  " }, images: {} },
        es: { fields: { headline: "Bienvenida", detail: "Gracias" }, images: { logo: 7 } },
      },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({
      id: expect.any(Number),
      campaignId: id,
      name: "Launch post",
      templateId: "sponsor",
      status: "active",
      latestVersion: 1,
      languages: ["es", "gl"],
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
      version: {
        number: 1,
        template: { id: "sponsor", version: 3 },
        languages: ["es", "gl"],
        author: { name: "Noa", surname: "Example" },
        createdAt: expect.any(String),
        content: {
          es: { fields: { headline: "Bienvenida", detail: "Gracias" }, images: { logo: 7 } },
          gl: { fields: { headline: "Benvida" }, images: {} },
        },
        missing: {
          en: { fields: ["detail", "headline"], images: ["logo"] },
          gl: { fields: ["detail"], images: ["logo"] },
        },
      },
    });
    const read = await call(headers, "GET", `/${id}/pieces/${res.json().id}`);
    expect(read.json()).toEqual(res.json());
  });

  it("keeps every saved version as it was and lists them newest first", async () => {
    const { editor, headers, piece, path } = await editorWithPiece();
    const saved = await save(headers, path, 1, spanish("Últimos días"), 3);
    expect(saved.statusCode).toBe(201);
    expect(saved.json()).toMatchObject({
      latestVersion: 2,
      version: { number: 2, template: { id: "announcement", version: 3 } },
    });
    expect((await call(headers, "GET", path)).json()).toEqual(saved.json());
    expect((await call(headers, "GET", `${path}/versions/1`)).json()).toEqual(piece.version);

    const history = (await call(headers, "GET", `${path}/versions`)).json();
    expect(history.total).toBe(2);
    expect(history.items.map((item: { number: number }) => item.number)).toEqual([2, 1]);
    expect(history.items[0]).not.toHaveProperty("content");
    const older = (await call(headers, "GET", `${path}/versions?limit=1&offset=1`)).json();
    expect(older).toEqual({ items: [history.items[1]], total: 2 });

    const missing = await call(headers, "GET", `${path}/versions/3`);
    expect(missing.statusCode).toBe(404);
    expect(reason(missing)).toBe("campaign_piece_version_not_found");

    expect(await auditRows(piece.id, "campaign_piece")).toEqual([
      {
        actor_id: editor,
        action: "created",
        before: null,
        after: { campaignId: piece.campaignId, status: "active", version: 1 },
        changed_fields: ["campaignId", "status", "version"],
      },
      {
        actor_id: editor,
        action: "version_saved",
        before: { version: 1 },
        after: { version: 2 },
        changed_fields: ["version"],
      },
    ]);
  });

  it("saves nothing when the content is the latest version's", async () => {
    const { headers, piece, path } = await editorWithPiece();
    const content = {
      en: { images: {}, fields: { title: "Open", date: "March" } },
      es: { fields: { title: "Abiertas" }, images: { photo: 5 } },
    };
    expect((await save(headers, path, 1, content)).statusCode).toBe(201);
    const reordered = {
      es: { images: { photo: 5 }, fields: { note: " ", title: "Abiertas" } },
      en: { fields: { date: "March", title: "Open" } },
    };
    const same = await save(headers, path, 2, reordered);
    expect(same.statusCode).toBe(200);
    expect(same.json().latestVersion).toBe(2);
    expect(await storedVersions(piece.id)).toEqual([1, 2]);
    expect(await auditRows(piece.id, "campaign_piece")).toHaveLength(2);

    expect((await save(headers, path, 2, reordered, 3)).statusCode).toBe(201);
  });

  it("refuses to save over a version the editor has not seen", async () => {
    const { headers, piece, path } = await editorWithPiece();
    await save(headers, path, 1, spanish("From someone else"));
    for (const basedOn of [1, 3]) {
      const refused = await save(headers, path, basedOn, spanish("Mine"));
      expect(refused.statusCode).toBe(409);
      expect(refused.json().error.details).toEqual({
        code: "campaign_piece_changed",
        latestVersion: 2,
      });
    }
    expect(await storedVersions(piece.id)).toEqual([1, 2]);
  });

  it("lets one of two simultaneous saves win and tells the other", async () => {
    const { headers, campaign, piece, path } = await editorWithPiece();
    const results = await whileCampaignIsLocked(campaign.id, 2, () =>
      Promise.all(["A", "B"].map((title) => save(headers, path, 1, spanish(title)))),
    );
    const statuses = results.map((res) => res.statusCode);
    expect(statuses.sort((left, right) => left - right)).toEqual([201, 409]);
    expect(await storedVersions(piece.id)).toEqual([1, 2]);
    const winner = results.find((res) => res.statusCode === 201);
    expect((await call(headers, "GET", path)).json()).toEqual(winner?.json());
  });

  it("creates and saves once for a retried request", async () => {
    const { editor, campaign, piece, path } = await editorWithPiece();
    const app = await getApp();
    await expectIdempotentReplay(
      app,
      editor,
      {
        method: "POST",
        url: `/api/campaigns/${campaign.id}/pieces`,
        key: "piece-1",
        payload: newPiece("Once"),
      },
      201,
      { entityType: "campaign_piece", entityId: (body) => body.id as number, action: "created" },
    );
    await expectIdempotentReplay(
      app,
      editor,
      {
        method: "POST",
        url: `/api/campaigns${path}/versions`,
        key: "version-1",
        payload: { basedOn: 1, templateVersion: 2, content: spanish("Again") },
      },
      201,
      { entityType: "campaign_piece", entityId: piece.id, action: "version_saved" },
    );
    expect(await storedVersions(piece.id)).toEqual([1, 2]);
  });

  it("renames a piece without touching its versions, and audits it without the name", async () => {
    const { editor, headers, piece, path } = await editorWithPiece();
    const { version, updatedAt: _created, ...before } = piece;
    const renamed = await rename(headers, path, "  Last places ");
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json()).toEqual({
      ...before,
      name: "Last places",
      updatedAt: expect.any(String),
    });
    expect((await call(headers, "GET", path)).json()).toEqual({ ...renamed.json(), version });

    expect((await rename(headers, path, "Last places")).json()).toEqual(renamed.json());
    const [, ...renames] = await auditRows(piece.id, "campaign_piece");
    expect(renames).toEqual([
      { actor_id: editor, action: "updated", before: null, after: null, changed_fields: ["name"] },
    ]);
  });

  it("keeps a rename and a save that arrive together", async () => {
    const { headers, campaign, path } = await editorWithPiece();
    const results = await whileCampaignIsLocked(campaign.id, 2, () =>
      Promise.all([rename(headers, path, "Together"), save(headers, path, 1, spanish("Both"))]),
    );
    expect(results.map((res) => res.statusCode)).toEqual([200, 201]);
    expect((await call(headers, "GET", path)).json()).toMatchObject({
      name: "Together",
      latestVersion: 2,
    });
  });

  it("renames once for a retried request", async () => {
    const { editor, piece, path } = await editorWithPiece();
    await expectIdempotentReplay(
      await getApp(),
      editor,
      {
        method: "PATCH",
        url: `/api/campaigns${path}`,
        key: "rename-1",
        payload: { name: "Once" },
      },
      200,
      { entityType: "campaign_piece", entityId: piece.id, action: "updated" },
    );
  });

  it.each([
    {},
    { name: "  " },
    { name: "x".repeat(121) },
    { name: "Two\nlines" },
    { name: "Fine", templateId: "sponsor" },
  ])("refuses to rename a piece with %j", async (body) => {
    const { headers, piece, path } = await editorWithPiece();
    expect((await call(headers, "PATCH", path, body)).statusCode).toBe(400);
    expect((await call(headers, "GET", path)).json()).toEqual(piece);
  });

  it("does not let a stored version change, even with SQL", async () => {
    const { piece } = await editorWithPiece();
    for (const change of ["content = '{}'", "number = 9", "template_version = 9"]) {
      await expect(
        pool.query(`UPDATE campaign_piece_versions SET ${change} WHERE piece_id = $1`, [piece.id]),
      ).rejects.toMatchObject({ code: "55006" });
    }
  });

  it.each([
    ["no language", {}],
    ["an unknown language", { fr: { fields: {}, images: {} } }],
    ["an unknown key in a variant", { es: { fields: {}, video: 3 } }],
    ["a field that is not text", { es: { fields: { title: 3 } } }],
    ["a field name with spaces", { es: { fields: { "my title": "x" } } }],
    ["a text over the limit", { es: { fields: { title: "x".repeat(2001) } } }],
    ["a null character", { es: { fields: { title: "a\0b" } } }],
    ["half an emoji", { es: { fields: { title: "a\ud83d" } } }],
    ["an image given as a path", { es: { images: { logo: "/etc/logo.png" } } }],
    [
      "too many fields",
      { es: { fields: Object.fromEntries(Array.from({ length: 31 }, (_, i) => [`f${i}`, "x"])) } },
    ],
  ])("rejects content with %s", async (_case, content) => {
    const { headers, campaign, path } = await editorWithPiece();
    const created = await call(headers, "POST", `/${campaign.id}/pieces`, {
      ...newPiece(),
      content,
    });
    expect(created.statusCode).toBe(400);
    expect((await save(headers, path, 1, content)).statusCode).toBe(400);
  });

  it("needs the exact capability for reading and for each mutation", async () => {
    const { piece, campaign, path } = await editorWithPiece();
    const reader = asUser(await createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_READ]));
    const writer = asUser(await createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_WRITE]));
    const reads = [`/${campaign.id}/pieces`, path, `${path}/versions`, `${path}/versions/1`];
    const writes: [Method, string, Record<string, unknown>?][] = [
      ["POST", `/${campaign.id}/pieces`, newPiece()],
      ["PATCH", path, { name: "Renamed" }],
      ["POST", `${path}/versions`, { basedOn: 1, templateVersion: 2, content: spanish("New") }],
      ["POST", `${path}/archive`],
      ["POST", `${path}/restore`],
    ];
    for (const url of reads) {
      expect((await call({}, "GET", url)).statusCode).toBe(401);
      expect((await call(writer, "GET", url)).statusCode).toBe(403);
      expect((await call(reader, "GET", url)).statusCode).toBe(200);
    }
    for (const [method, url, payload] of writes) {
      expect((await call({}, method, url, payload)).statusCode).toBe(401);
      expect((await call(reader, method, url, payload)).statusCode).toBe(403);
    }
    expect(await storedVersions(piece.id)).toEqual([1]);
  });

  it("pages in a stable order with a total, filtered by status", async () => {
    const headers = asUser(await createEditor());
    const { id } = await createCampaign(headers);
    const other = await createCampaign(headers, "Another campaign");
    await createPiece(headers, other.id);
    const ids: number[] = [];
    for (const name of ["One", "Two", "Three"]) {
      ids.push((await createPiece(headers, id, name)).id);
    }
    // Same instant: only the id can break the tie.
    await pool.query("UPDATE campaign_pieces SET created_at = '2026-12-01T10:00:00Z'");
    await call(headers, "POST", `/${id}/pieces/${ids[0]}/archive`);

    const page = async (query = "") => {
      const body = (await call(headers, "GET", `/${id}/pieces${query}`)).json();
      return { ids: body.items.map((item: { id: number }) => item.id), total: body.total };
    };
    expect(await page()).toEqual({ ids: [ids[2], ids[1], ids[0]], total: 3 });
    expect(await page("?limit=1&offset=1")).toEqual({ ids: [ids[1]], total: 3 });
    expect(await page("?status=active")).toEqual({ ids: [ids[2], ids[1]], total: 2 });
    expect(await page("?status=archived")).toEqual({ ids: [ids[0]], total: 1 });
  });

  it("makes an archived piece read-only until it is restored", async () => {
    const { headers, piece, path } = await editorWithPiece();
    for (let attempt = 0; attempt < 2; attempt += 1) {
      expect((await call(headers, "POST", `${path}/archive`)).json().status).toBe("archived");
    }
    const refused = await save(headers, path, 1, spanish("Late"));
    expect(refused.statusCode).toBe(409);
    expect(reason(refused)).toBe("campaign_piece_archived");
    expect(reason(await rename(headers, path, "Late"))).toBe("campaign_piece_archived");
    expect((await call(headers, "GET", path)).json().name).toBe(piece.name);

    expect((await call(headers, "POST", `${path}/restore`)).json().status).toBe("active");
    expect((await save(headers, path, 1, spanish("Late"))).statusCode).toBe(201);
    const actions = (await auditRows(piece.id, "campaign_piece")).map((row) => row.action);
    expect(actions).toEqual(["created", "archived", "restored", "version_saved"]);
  });

  it("refuses every write in an archived campaign and still reads it", async () => {
    const { headers, campaign, path } = await editorWithPiece();
    await call(headers, "POST", `/${campaign.id}/archive`);
    const writes = [
      await call(headers, "POST", `/${campaign.id}/pieces`, newPiece()),
      await save(headers, path, 1, spanish("Late")),
      await rename(headers, path, "Late"),
      await call(headers, "POST", `${path}/archive`),
      await call(headers, "POST", `${path}/restore`),
    ];
    for (const res of writes) {
      expect(res.statusCode).toBe(409);
      expect(reason(res)).toBe("campaign_archived");
    }
    expect((await call(headers, "GET", path)).statusCode).toBe(200);
  });
});

/** Every route that names a piece, as the caller would use it. */
const everyUse = async (headers: Headers, path: string) => [
  await call(headers, "GET", path),
  await call(headers, "GET", `${path}/versions`),
  await call(headers, "GET", `${path}/versions/1`),
  await save(headers, path, 1, spanish("Taken")),
  await rename(headers, path, "Taken"),
  await call(headers, "POST", `${path}/archive`),
  await call(headers, "POST", `${path}/restore`),
];

describe("campaign pieces out of reach (H54, #1420)", () => {
  it("does not find a piece through another campaign", async () => {
    const { headers, piece } = await editorWithPiece();
    const other = await createCampaign(headers, "Another campaign");
    for (const res of await everyUse(headers, `/${other.id}/pieces/${piece.id}`)) {
      expect(res.statusCode).toBe(404);
      expect(reason(res)).toBe("campaign_piece_not_found");
    }
    expect(await storedVersions(piece.id)).toEqual([1]);
  });

  it("does not find another edition's pieces", async () => {
    const { admin } = await setup();
    const there = scoped(admin, "e2");
    const { id } = await createCampaign(there);
    const piece = await createPiece(there, id);
    const { rows } = await pool.query(
      `SELECT p.event_key AS piece, v.event_key AS version
         FROM campaign_pieces p JOIN campaign_piece_versions v ON v.piece_id = p.id`,
    );
    expect(rows).toEqual([{ piece: "e2", version: "e2" }]);

    const attempts = [
      ...(await everyUse(scoped(admin), `/${id}/pieces/${piece.id}`)),
      await call(scoped(admin), "GET", `/${id}/pieces`),
      await call(scoped(admin), "POST", `/${id}/pieces`, newPiece()),
    ];
    for (const res of attempts) {
      expect(res.statusCode).toBe(404);
      expect(reason(res)).toBe("campaign_not_found");
    }
  });

  it("keeps a closed edition's pieces readable and frozen", async () => {
    await setup();
    const editor = await createEditor();
    await pool.query("UPDATE user_roles SET event_key = 'old' WHERE user_id = $1", [editor]);
    const old = scoped(editor, "old");
    const { id } = await createCampaign(old);
    const piece = await createPiece(old, id);
    await closeOld();

    const path = `/${id}/pieces/${piece.id}`;
    expect((await call(old, "GET", path)).json()).toEqual(piece);
    const writes = [
      await save(old, path, 1, spanish("Too late")),
      await rename(old, path, "Too late"),
    ];
    for (const refused of writes) {
      expect(refused.statusCode).toBe(409);
      expect(refused.json().error.code).toBe("edition_closed");
    }
    for (const table of ["campaign_pieces", "campaign_piece_versions"]) {
      await expect(pool.query(`DELETE FROM ${table}`)).rejects.toMatchObject({ code: "HKE01" });
    }
  });

  it("keeps review accounts and organizers out of each other's pieces", async () => {
    const { headers, campaign, path } = await editorWithPiece();
    const reviewer = await createEditor();
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [reviewer]);
    const synthetic = await createCampaign(asUser(reviewer), "Synthetic");
    const syntheticPiece = await createPiece(asUser(reviewer), synthetic.id);

    for (const [caller, campaignId, foreign] of [
      [asUser(reviewer), campaign.id, path],
      [headers, synthetic.id, `/${synthetic.id}/pieces/${syntheticPiece.id}`],
    ] as const) {
      expect((await call(caller, "GET", `/${campaignId}/pieces`)).statusCode).toBe(404);
      for (const res of await everyUse(caller, foreign)) expect(res.statusCode).toBe(404);
    }
  });

  it("clears the author while the account is being removed, before its row goes", async () => {
    const { withTransaction } = await import("../../src/db/pool.js");
    const { scrubRelationships } = await import("../../src/modules/account-removal/scrub.js");
    const { editor } = await editorWithPiece();
    await withTransaction((client) => scrubRelationships(client, { id: editor } as never));
    const { rows } = await pool.query("SELECT created_by FROM campaign_piece_versions");
    expect(rows).toEqual([{ created_by: null }]);
  });

  it("keeps a removed author's versions without their name and deletes a review account's", async () => {
    const { runAccountRemoval } = await import("../../src/modules/account-removal/removal.js");
    const admin = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    const { editor, piece, path } = await editorWithPiece();
    const reviewer = await createEditor();
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [reviewer]);
    const synthetic = await createCampaign(asUser(reviewer), "Synthetic");
    await createPiece(asUser(reviewer), synthetic.id);

    for (const targetId of [editor, reviewer]) {
      await runAccountRemoval({ targetId, actorId: admin, source: "admin" });
    }
    const { rows } = await pool.query("SELECT piece_id, created_by FROM campaign_piece_versions");
    expect(rows).toEqual([{ piece_id: piece.id, created_by: null }]);
    expect((await call(asUser(admin), "GET", path)).json()).toEqual({
      ...piece,
      version: { ...piece.version, author: null },
    });
  });
});
