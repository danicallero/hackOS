import "./env.js";
import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import type { CampaignDeliveryDetail } from "@hackos/shared/campaigns";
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
import { AUDITED_POST, deliveryWorld, filesOf, POST_ON_X } from "./delivery-fixtures.js";
import { png } from "./files.js";
import {
  auditRows,
  type Method,
  reason,
  untilCampaignRequestsWait,
  whileCampaignIsLocked,
} from "./fixtures.js";
import { type Headers, notice } from "./render-fixtures.js";

const getApp = useTestApp();
const world = deliveryWorld(getApp);
const { call, createCampaign, producerWithPiece, uploaded, rendered, create } = world;
const { createApprover, approve, withDraft, withApproved, detail } = world;

const edit = (headers: Headers, path: string, change: Record<string, unknown>, basedOn = 1) =>
  call(headers, "PATCH", path, { basedOn, ...change });

const items = (...assetIds: number[]) => ({ items: assetIds.map((assetId) => ({ assetId })) });

const auditOf = ({ id }: CampaignDeliveryDetail) => auditRows(id, "campaign_delivery");

const statuses = (results: { statusCode: number }[]) =>
  results.map((res) => res.statusCode).sort((left, right) => left - right);

describe("campaign deliveries (H53, #1420)", () => {
  it("pins the exact files in order, with the version each one was made from", async () => {
    const { producer, headers, id, piece } = await producerWithPiece();
    await pool.query("UPDATE users SET name = 'Noa', surname = 'Example' WHERE id = $1", [
      producer,
    ]);
    const made = await rendered(headers, id, piece);
    const file = await uploaded(headers, id);
    const delivery = await create(headers, id, [file.id, made]);
    expect(delivery).toEqual({
      id: expect.any(Number),
      campaignId: id,
      plannedOn: null,
      kind: "social",
      name: "Post",
      status: "draft",
      revision: 1,
      author: { name: "Noa", surname: "Example" },
      approval: null,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
      items: [
        { asset: file, source: null },
        {
          asset: expect.objectContaining({ id: made, origin: "generated" }),
          source: {
            pieceId: Number(piece.split("/").at(-1)),
            pieceName: "Aviso",
            pieceStatus: "active",
            version: 1,
            language: "es",
            format: "square",
          },
        },
      ],
      scheduledSend: null,
      send: null,
      post: POST_ON_X,
      publication: null,
      companyReviews: [],
      problems: [],
    });
    expect(await auditOf(delivery)).toMatchObject([
      {
        actor_id: producer,
        action: "created",
        after: {
          ...{ campaignId: id, kind: "social", status: "draft", revision: 1 },
          assetIds: [file.id, made],
        },
      },
    ]);

    const path = `/${id}/deliveries/${delivery.id}`;
    const saved = await call(headers, "POST", `${piece}/versions`, {
      ...{ basedOn: 1, templateVersion: CAMPAIGN_TEMPLATES.notice.version },
      content: { es: notice("Otra aula") },
    });
    expect(saved.statusCode).toBe(201);
    await world.asked(headers, piece, undefined, 2);
    expect(await detail(headers, path)).toEqual(delivery);
  });

  it("refuses files that are repeated, too many or not of the campaign", async () => {
    const { headers, id } = await producerWithPiece();
    const file = await uploaded(headers, id);
    const other = await createCampaign(headers, "Another campaign");
    const foreign = await uploaded(headers, other.id);
    const tried = (assetIds: number[]) =>
      call(headers, "POST", `/${id}/deliveries`, {
        ...{ kind: "social", name: "Post" },
        ...items(...assetIds),
      });
    expect((await tried([file.id, file.id])).statusCode).toBe(400);
    expect((await tried(Array.from({ length: 21 }, (_, index) => index + 1))).statusCode).toBe(400);
    const refused = await tried([file.id, foreign.id]);
    expect(refused.statusCode).toBe(404);
    expect(reason(refused)).toBe("campaign_asset_not_found");
    expect((await call(headers, "GET", `/${id}/deliveries`)).json()).toEqual({
      ...{ items: [], total: 0 },
    });
  });

  it("pages newest first with a total, filtered by status and kind", async () => {
    const { headers, id, delivery, path } = await withDraft();
    const mail = await create(headers, id, [], "email");
    const last = await create(headers, id, []);
    await call(headers, "POST", `${path}/cancel`);
    const page = async (query = "") => {
      const body = (await call(headers, "GET", `/${id}/deliveries${query}`)).json();
      return { ids: body.items.map((item: { id: number }) => item.id), total: body.total };
    };
    expect(await page()).toEqual({ ids: [last.id, mail.id, delivery.id], total: 3 });
    expect(await page("?limit=1&offset=1")).toEqual({ ids: [mail.id], total: 3 });
    expect(await page("?status=canceled")).toEqual({ ids: [delivery.id], total: 1 });
    expect(await page("?kind=social&status=draft")).toEqual({ ids: [last.id], total: 1 });
  });

  it("needs the exact capability for each action", async () => {
    const { id, path } = await withDraft();
    const only = async (capability: string) =>
      asUser(await createUserWithCapabilities([capability as never]));
    const callers = {
      read: await only(CAPABILITIES.CAMPAIGNS_READ),
      write: await only(CAPABILITIES.CAMPAIGNS_WRITE),
      render: await only(CAPABILITIES.CAMPAIGNS_RENDER),
      approve: await only(CAPABILITIES.CAMPAIGNS_APPROVE),
    };
    const uses: [keyof typeof callers, Method, string, Record<string, unknown>?][] = [
      ["read", "GET", `/${id}/deliveries`],
      ["read", "GET", path],
      ["write", "POST", `/${id}/deliveries`, { kind: "email", name: "Mail" }],
      ["write", "PATCH", path, { basedOn: 1, name: "New" }],
      ["approve", "POST", `${path}/approve`, { revision: 2 }],
      ["approve", "POST", `${path}/withdraw-approval`],
      ["write", "POST", `${path}/cancel`],
    ];
    for (const [allowed, method, url, payload] of uses) {
      expect((await call({}, method, url, payload)).statusCode).toBe(401);
      for (const [name, headers] of Object.entries(callers)) {
        if (name === allowed) continue;
        expect((await call(headers, method, url, payload)).statusCode, `${name} ${url}`).toBe(403);
      }
      expect((await call(callers[allowed], method, url, payload)).statusCode, url).toBeLessThan(
        300,
      );
    }
  });
});

describe("approving a delivery (H53, #1420)", () => {
  it("records who approved which files and when", async () => {
    const { approver, approverHeaders, headers, path, file, delivery } = await withDraft();
    await pool.query("UPDATE users SET name = 'Iria', surname = 'Example' WHERE id = $1", [
      approver,
    ]);
    const res = await approve(approverHeaders, path);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      ...delivery,
      ...{ status: "approved", revision: 2, updatedAt: expect.any(String) },
      approval: {
        ...{ by: { name: "Iria", surname: "Example" }, at: expect.any(String) },
        unpublishedResult: false,
        hiddenCompany: false,
      },
    });
    expect(await detail(headers, path)).toEqual(res.json());
    expect((await auditOf(delivery)).at(-1)).toMatchObject({
      ...{ actor_id: approver, action: "approved" },
      before: { status: "draft", revision: 1 },
      after: { status: "approved", revision: 2, assetIds: [file.id] },
    });
  });

  it("lets whoever made it approve it", async () => {
    const author = asUser(
      await createUserWithCapabilities([
        ...[CAPABILITIES.CAMPAIGNS_READ, CAPABILITIES.CAMPAIGNS_WRITE],
        CAPABILITIES.CAMPAIGNS_APPROVE,
      ]),
    );
    const { id } = await createCampaign(author);
    const { id: deliveryId } = await create(author, id, [(await uploaded(author, id)).id]);
    expect((await approve(author, `/${id}/deliveries/${deliveryId}`)).statusCode).toBe(200);
  });

  it("approves only the revision the approver has seen", async () => {
    const { headers, approverHeaders, path } = await withDraft();
    await edit(headers, path, { name: "Changed" });
    const refused = await approve(approverHeaders, path, 1);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.details).toEqual({
      ...{ code: "campaign_delivery_changed", revision: 2 },
    });
    expect((await approve(approverHeaders, path, 2)).statusCode).toBe(200);
  });

  it("approves once for a retried or repeated request", async () => {
    const { approver, approverHeaders, id, path, delivery } = await withDraft();
    await expectIdempotentReplay(
      await getApp(),
      approver,
      {
        method: "POST",
        url: `/api/campaigns/${id}/deliveries/${delivery.id}/approve`,
        key: "approve-1",
        payload: { revision: 1 },
      },
      200,
      { entityType: "campaign_delivery", entityId: delivery.id, action: "approved" },
    );
    expect((await approve(approverHeaders, path, 2)).json().revision).toBe(2);
    expect(await auditOf(delivery)).toHaveLength(2);
  });

  it("goes back to draft without its approval when somebody edits it", async () => {
    const { producer, headers, id, path, file, delivery } = await withApproved();
    const second = await uploaded(headers, id, { bytes: await png(10, 10) });
    const res = await edit(headers, path, items(second.id, file.id), 2);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ status: "draft", revision: 3, approval: null });
    expect(filesOf(res.json())).toEqual([second.id, file.id]);
    expect((await auditOf(delivery)).at(-1)).toEqual({
      ...{ actor_id: producer, action: "updated", changed_fields: ["items", "status"] },
      before: { status: "approved", revision: 2, assetIds: [file.id], post: AUDITED_POST },
      after: {
        ...{ campaignId: id, status: "draft", revision: 3, assetIds: [second.id, file.id] },
        post: AUDITED_POST,
      },
    });
  });

  it("keeps the approval when an edit changes nothing", async () => {
    const { headers, path, file, delivery } = await withApproved();
    const same = await edit(headers, path, { name: "Post", ...items(file.id) }, 2);
    expect(same.json()).toEqual(delivery);
    expect(await auditOf(delivery)).toHaveLength(2);
  });

  it("withdraws the approval and cancels, each once", async () => {
    const { headers, approverHeaders, path, delivery } = await withApproved();
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const draft = await call(approverHeaders, "POST", `${path}/withdraw-approval`);
      expect(draft.json()).toMatchObject({ status: "draft", revision: 3, approval: null });
    }
    expect((await approve(approverHeaders, path, 3)).statusCode).toBe(200);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const canceled = await call(headers, "POST", `${path}/cancel`);
      expect(canceled.json()).toMatchObject({ status: "canceled", revision: 5, approval: null });
    }
    expect((await auditOf(delivery)).map(({ action }) => action)).toEqual([
      ...["created", "approved", "approval_withdrawn", "approved", "canceled"],
    ]);
    for (const res of [
      await edit(headers, path, { name: "Late" }, 5),
      await approve(approverHeaders, path, 5),
      await call(approverHeaders, "POST", `${path}/withdraw-approval`),
    ]) {
      expect(res.statusCode).toBe(409);
      expect(reason(res)).toBe("campaign_delivery_canceled");
    }
  });
});

describe("deliveries changed at the same time (H53, #1420)", () => {
  it("lets one of two simultaneous edits win and tells the other", async () => {
    const { headers, id, path } = await withDraft();
    const results = await whileCampaignIsLocked(id, 2, () =>
      Promise.all(["A", "B"].map((name) => edit(headers, path, { name }))),
    );
    expect(statuses(results)).toEqual([200, 409]);
    const winner = results.find(({ statusCode }) => statusCode === 200);
    expect(await detail(headers, path)).toEqual(winner?.json());
  });

  it("never approves an edit nobody saw", async () => {
    const { headers, approverHeaders, id, path, delivery } = await withDraft();
    const results = await whileCampaignIsLocked(id, 2, () =>
      Promise.all([edit(headers, path, { name: "Unseen" }), approve(approverHeaders, path)]),
    );
    expect(statuses(results)).toEqual([200, 409]);
    const isApproved = results[1]?.statusCode === 200;
    expect(await detail(headers, path)).toMatchObject({
      ...{ revision: 2, status: isApproved ? "approved" : "draft" },
      name: isApproved ? delivery.name : "Unseen",
    });
  });

  it("does not approve a delivery whose file is being archived", async () => {
    const { headers, approverHeaders, id, path, file } = await withDraft();
    const holder = await pool.connect();
    try {
      await holder.query("BEGIN");
      await holder.query("SELECT 1 FROM campaigns WHERE id = $1 FOR UPDATE", [id]);
      await holder.query("UPDATE campaign_assets SET status = 'archived' WHERE id = $1", [file.id]);
      const approval = approve(approverHeaders, path);
      await untilCampaignRequestsWait(1);
      await holder.query("COMMIT");
      expect(reason(await approval)).toBe("campaign_delivery_not_ready");
    } finally {
      holder.release(true);
    }
    expect(await detail(headers, path)).toMatchObject({ status: "draft" });
  });
});

describe("files of a delivery (#1420)", () => {
  it("does not delete a file that a draft or an approved delivery pins", async () => {
    const { headers, approverHeaders, id, path, file } = await withDraft();
    const remove = () => call(headers, "DELETE", `/${id}/assets/${file.id}`);
    expect(reason(await remove())).toBe("campaign_asset_in_use");
    await approve(approverHeaders, path);
    const refused = await remove();
    expect(refused.statusCode).toBe(409);
    expect(reason(refused)).toBe("campaign_asset_in_use");
    expect(filesOf(await detail(headers, path))).toEqual([file.id]);
  });

  it("does not delete the rendered file of a delivery either", async () => {
    const { headers, id, piece } = await producerWithPiece();
    const made = await rendered(headers, id, piece);
    await create(headers, id, [made]);
    const refused = await call(headers, "DELETE", `/${id}/assets/${made}`);
    expect(reason(refused)).toBe("campaign_asset_in_use");
  });

  it("deletes it once the delivery is canceled or edited to leave it out", async () => {
    const { headers, id, path, file } = await withDraft();
    const second = await uploaded(headers, id, { bytes: await png(10, 10) });
    await edit(headers, path, items(second.id));
    expect((await call(headers, "DELETE", `/${id}/assets/${file.id}`)).statusCode).toBe(204);
    await call(headers, "POST", `${path}/cancel`);
    expect((await call(headers, "DELETE", `/${id}/assets/${second.id}`)).statusCode).toBe(204);
    expect(await detail(headers, path)).toMatchObject({
      ...{ status: "canceled", items: [], problems: [] },
    });
  });

  it("does not let SQL change what was approved, nor revive a canceled delivery", async () => {
    const { headers, id, path, file, delivery } = await withApproved();
    const second = await uploaded(headers, id, { bytes: await png(10, 10) });
    const refused = async (sql: string, ...values: unknown[]) =>
      expect(pool.query(sql, values), sql).rejects.toMatchObject({ code: "55006" });
    const insert = `INSERT INTO campaign_delivery_items (delivery_id, campaign_id, position, asset_id)
      VALUES ($1, $2, 2, $3)`;
    for (const change of [
      ...["name = 'x'", "revision = 9", "approved_at = now()", "kind = 'email'"],
      "approved_by = created_by",
    ]) {
      await refused(`UPDATE campaign_deliveries SET ${change}`);
    }
    await refused("DELETE FROM campaign_delivery_items");
    await refused("UPDATE campaign_delivery_items SET asset_id = $1", second.id);
    await refused(insert, delivery.id, id, second.id);
    await expect(
      pool.query("DELETE FROM campaign_assets WHERE id = $1", [file.id]),
    ).rejects.toMatchObject({ code: "23503" });
    await call(headers, "POST", `${path}/cancel`);
    await refused("UPDATE campaign_deliveries SET status = 'draft'");
    await refused("UPDATE campaign_deliveries SET name = 'x'");
    await refused(insert, delivery.id, id, second.id);
  });

  it("cannot hold another campaign's file, even with SQL", async () => {
    const { headers, delivery, id } = await withDraft();
    const other = await createCampaign(headers, "Another campaign");
    const foreign = await uploaded(headers, other.id);
    for (const campaignId of [id, other.id]) {
      await expect(
        pool.query(
          `INSERT INTO campaign_delivery_items (delivery_id, campaign_id, position, asset_id)
           VALUES ($1, $2, 2, $3)`,
          [delivery.id, campaignId, foreign.id],
        ),
      ).rejects.toMatchObject({ code: "23503" });
    }
  });
});

/** Every route that names a delivery, as the caller would use it. */
const everyUse = async (headers: Headers, path: string) => [
  await call(headers, "GET", path),
  await edit(headers, path, { name: "Taken" }),
  await approve(headers, path),
  await call(headers, "POST", `${path}/withdraw-approval`),
  await call(headers, "POST", `${path}/cancel`),
];

const createLead = () =>
  createUserWithCapabilities([
    ...[CAPABILITIES.CAMPAIGNS_READ, CAPABILITIES.CAMPAIGNS_WRITE],
    CAPABILITIES.CAMPAIGNS_APPROVE,
  ]);

describe("deliveries out of reach (H54, #1420)", () => {
  it("does not find a delivery through another campaign or edition", async () => {
    const { admin } = await setup();
    const there = scoped(admin, "e2");
    const { id } = await createCampaign(there);
    const { id: deliveryId } = await create(there, id, [(await uploaded(there, id)).id]);
    const { rows } = await pool.query(
      `SELECT d.event_key AS delivery, i.event_key AS item FROM campaign_deliveries d
         JOIN campaign_delivery_items i ON i.delivery_id = d.id`,
    );
    expect(rows).toEqual([{ delivery: "e2", item: "e2" }]);
    const sibling = await createCampaign(there, "Another campaign");
    for (const res of await everyUse(there, `/${sibling.id}/deliveries/${deliveryId}`)) {
      expect(res.statusCode).toBe(404);
      expect(reason(res)).toBe("campaign_delivery_not_found");
    }
    for (const res of [
      ...(await everyUse(scoped(admin), `/${id}/deliveries/${deliveryId}`)),
      await call(scoped(admin), "GET", `/${id}/deliveries`),
    ]) {
      expect(res.statusCode).toBe(404);
      expect(reason(res)).toBe("campaign_not_found");
    }
  });

  it("refuses every write in an archived campaign and still reads it", async () => {
    const { headers, approverHeaders, id, path, delivery } = await withApproved();
    await call(headers, "POST", `/${id}/archive`);
    for (const res of [
      await call(headers, "POST", `/${id}/deliveries`, { kind: "email", name: "Mail" }),
      await edit(headers, path, { name: "Late" }, 2),
      await approve(approverHeaders, path, 2),
      await call(approverHeaders, "POST", `${path}/withdraw-approval`),
      await call(headers, "POST", `${path}/cancel`),
    ]) {
      expect(res.statusCode).toBe(409);
      expect(reason(res)).toBe("campaign_archived");
    }
    expect(await detail(headers, path)).toEqual(delivery);
  });

  it("keeps a closed edition's deliveries readable and frozen", async () => {
    const { admin } = await setup();
    const lead = await createLead();
    await pool.query("UPDATE user_roles SET event_key = 'old' WHERE user_id = $1", [lead]);
    const old = scoped(lead, "old");
    const { id } = await createCampaign(old);
    const { id: deliveryId } = await create(old, id, [(await uploaded(old, id)).id]);
    const path = `/${id}/deliveries/${deliveryId}`;
    const before = await detail(old, path);
    await closeOld();
    expect(await detail(old, path)).toEqual(before);
    // A superadmin can write in a closed edition, but nothing goes out from it.
    for (const headers of [old, scoped(admin, "old")]) {
      const refused = await approve(headers, path);
      expect(refused.statusCode).toBe(409);
      expect(refused.json().error.code).toBe("edition_closed");
    }
    for (const table of ["campaign_delivery_items", "campaign_deliveries"]) {
      await expect(pool.query(`DELETE FROM ${table}`)).rejects.toMatchObject({ code: "HKE01" });
    }
  });

  it("keeps review accounts and organizers out of each other's deliveries", async () => {
    const { headers, id, path } = await withDraft();
    const reviewer = await createLead();
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [reviewer]);
    const synthetic = await createCampaign(asUser(reviewer), "Synthetic");
    const { id: deliveryId } = await create(asUser(reviewer), synthetic.id, []);
    expect((await call(asUser(reviewer), "GET", `/${id}/deliveries`)).statusCode).toBe(404);
    for (const res of await everyUse(asUser(reviewer), path)) expect(res.statusCode).toBe(404);
    const foreign = `/${synthetic.id}/deliveries/${deliveryId}`;
    expect((await call(headers, "GET", foreign)).statusCode).toBe(404);
    expect((await edit(headers, foreign, { name: "Taken" })).statusCode).toBe(404);
  });

  it("clears both people while their account is being removed, before its row goes", async () => {
    const { withTransaction } = await import("../../src/db/pool.js");
    const { scrubRelationships } = await import("../../src/modules/account-removal/scrub.js");
    const { producer, approver } = await withApproved();
    const people = async () =>
      (await pool.query("SELECT created_by, approved_by FROM campaign_deliveries")).rows[0];
    const scrub = (id: number) =>
      withTransaction((client) => scrubRelationships(client, { id } as never));
    await scrub(approver);
    expect(await people()).toEqual({ created_by: producer, approved_by: null });
    await scrub(producer);
    expect(await people()).toEqual({ created_by: null, approved_by: null });
  });

  it("keeps an approval without the name of who gave it", async () => {
    const { runAccountRemoval } = await import("../../src/modules/account-removal/removal.js");
    const admin = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    const { producer, approver, path, delivery } = await withApproved();
    for (const targetId of [approver, producer]) {
      await runAccountRemoval({ targetId, actorId: admin, source: "admin" });
    }
    expect(await detail(asUser(admin), path)).toMatchObject({
      ...{ status: "approved", revision: 2, author: null },
      approval: { ...delivery.approval, by: null },
    });
    const { rows } = await pool.query("SELECT created_by, approved_by FROM campaign_deliveries");
    expect(rows).toEqual([{ created_by: null, approved_by: null }]);
  });

  it("forgets the stored answers that name whoever removes their account", async () => {
    const { runAccountRemoval } = await import("../../src/modules/account-removal/removal.js");
    const admin = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    const { headers, approver, approverHeaders, path } = await withDraft();
    await pool.query("UPDATE users SET name = 'Noa', surname = 'Example' WHERE id = $1", [
      approver,
    ]);
    await approve(approverHeaders, path);
    const answers = async () =>
      (await pool.query("SELECT key FROM idempotency_keys WHERE key LIKE 'kept-%' ORDER BY key"))
        .rows;
    const app = await getApp();
    const repeat = (key: string, name: string) =>
      app.inject({
        ...{ method: "PATCH", url: `/api/campaigns${path}` },
        headers: { ...headers, "idempotency-key": key },
        payload: { basedOn: 2, name },
      });
    expect((await repeat("kept-with-name", "Post")).json().approval.by.name).toBe("Noa");
    expect((await repeat("kept-without", "Changed")).json().approval).toBeNull();
    expect(await answers()).toHaveLength(2);
    await runAccountRemoval({ targetId: approver, actorId: admin, source: "admin" });
    expect(await answers()).toEqual([{ key: "kept-without" }]);
  });

  it("deletes a review account's approved delivery with its campaign and files", async () => {
    const { runAccountRemoval } = await import("../../src/modules/account-removal/removal.js");
    const admin = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    const { producer, headers, id, piece } = await producerWithPiece();
    const { approverHeaders } = await createApprover();
    const made = await rendered(headers, id, piece);
    const { id: deliveryId } = await create(headers, id, [made, (await uploaded(headers, id)).id]);
    expect((await approve(approverHeaders, `/${id}/deliveries/${deliveryId}`)).statusCode).toBe(
      200,
    );
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [producer]);
    await runAccountRemoval({ targetId: producer, actorId: admin, source: "admin" });
    const { rows } = await pool.query(
      `SELECT (SELECT count(*) FROM campaigns)::int AS campaigns,
              (SELECT count(*) FROM campaign_deliveries)::int AS deliveries,
              (SELECT count(*) FROM campaign_delivery_items)::int AS items,
              (SELECT count(*) FROM campaign_assets)::int AS assets`,
    );
    expect(rows).toEqual([{ campaigns: 0, deliveries: 0, items: 0, assets: 0 }]);
  });
});
