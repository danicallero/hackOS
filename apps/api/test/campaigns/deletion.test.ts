import "./env.js";
import { DeleteObjectsCommand } from "@aws-sdk/client-s3";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { afterEach, describe, expect, it, vi } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { deliveryWorld } from "./delivery-fixtures.js";
import { interceptStorage, storedKeys } from "./files.js";
import { auditRows, reason, whileCampaignIsLocked } from "./fixtures.js";
import { type Headers, notice, work } from "./render-fixtures.js";
import { scheduleWorld } from "./schedule-fixtures.js";

const getApp = useTestApp();
const world = deliveryWorld(getApp);
const { call, producerWithPiece, producerWithRender, createPiece, uploaded, rendered } = world;
const { create, createCampaign, withDraft, withApproved } = world;
const { scheduled } = scheduleWorld(getApp);

const remove = (headers: Headers, path: string) => call(headers, "DELETE", path);
const idOf = (path: string) => Number(path.split("/").at(-1));
const count = async (table: string): Promise<number> =>
  (await pool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;

afterEach(() => vi.restoreAllMocks());

describe("deleting a piece (H53, #1420)", () => {
  it("takes its versions, renders and generated files, and keeps the uploaded ones", async () => {
    const { producer, headers, id, piece } = await producerWithPiece();
    await rendered(headers, id, piece);
    const photo = await uploaded(headers, id);
    expect(await storedKeys(id)).toHaveLength(2);

    expect((await remove(headers, piece)).statusCode).toBe(204);
    expect(await count("campaign_piece_versions")).toBe(0);
    expect(await count("campaign_renders")).toBe(0);
    expect((await call(headers, "GET", `/${id}/assets`)).json()).toMatchObject({
      ...{ total: 1, items: [{ id: photo.id }] },
    });
    expect(await storedKeys(id)).toHaveLength(1);
    const again = await remove(headers, piece);
    expect(again.statusCode).toBe(404);
    expect(reason(again)).toBe("campaign_piece_not_found");
    expect(await auditRows(idOf(piece), "campaign_piece")).toMatchObject([
      {
        ...{ actor_id: producer, action: "deleted", after: null },
        before: { campaignId: id, status: "active", version: 1 },
      },
    ]);
  });

  it("also deletes an archived one", async () => {
    const { headers, piece } = await producerWithPiece();
    await call(headers, "POST", `${piece}/archive`);
    expect((await remove(headers, piece)).statusCode).toBe(204);
  });

  it("keeps one whose file is in an email or a post, until that is canceled", async () => {
    const { headers, id, piece } = await producerWithPiece();
    const { id: delivery } = await create(headers, id, [await rendered(headers, id, piece)]);
    const refused = await remove(headers, piece);
    expect(refused.statusCode).toBe(409);
    expect(reason(refused)).toBe("campaign_piece_in_use");
    expect((await call(headers, "GET", piece)).statusCode).toBe(200);
    expect(await storedKeys(id)).toHaveLength(1);

    const path = `/${id}/deliveries/${delivery}`;
    await call(headers, "POST", `${path}/cancel`);
    expect((await remove(headers, piece)).statusCode).toBe(204);
    expect((await call(headers, "GET", path)).json()).toMatchObject({
      ...{ status: "canceled", items: [] },
    });
    expect(await storedKeys(id)).toEqual([]);
  });

  it("keeps one whose file another piece draws", async () => {
    const { headers, id, piece } = await producerWithPiece();
    const photo = await rendered(headers, id, piece);
    const other = await createPiece(headers, id, {
      ...{ name: "Other", template: "announcement" },
      content: { es: { fields: { title: "Hola" }, images: { photo } } },
    });
    expect(reason(await remove(headers, piece))).toBe("campaign_piece_in_use");
    expect((await remove(headers, other)).statusCode).toBe(204);
    expect((await remove(headers, piece)).statusCode).toBe(204);
  });

  it("leaves no file of a render that was waiting or ends meanwhile", async () => {
    const { headers, id, piece } = await producerWithRender();
    const [res] = await whileCampaignIsLocked(id, 1, () =>
      Promise.all([remove(headers, piece), work()]),
    );
    expect(res.statusCode).toBe(204);
    await work();
    expect(await count("campaign_assets")).toBe(0);
    expect(await storedKeys(id)).toEqual([]);
  });

  it("is deleted once when two people do it together", async () => {
    const { headers, id, piece } = await producerWithPiece();
    const results = await whileCampaignIsLocked(id, 2, () =>
      Promise.all([remove(headers, piece), remove(headers, piece)]),
    );
    expect(results.map(({ statusCode }) => statusCode).toSorted()).toEqual([204, 404]);
    expect(await auditRows(idOf(piece), "campaign_piece")).toHaveLength(1);
  });

  it("stays whole when storage cannot delete its files", async () => {
    const { headers, id, piece } = await producerWithPiece();
    await rendered(headers, id, piece);
    interceptStorage(DeleteObjectsCommand, () => Promise.reject(new Error("storage is down")));
    expect((await remove(headers, piece)).statusCode).toBe(503);
    vi.restoreAllMocks();
    expect((await call(headers, "GET", piece)).statusCode).toBe(200);
    expect((await remove(headers, piece)).statusCode).toBe(204);
  });

  it("needs campaigns:write and an active campaign", async () => {
    const { headers, id, piece } = await producerWithPiece();
    const reader = asUser(await createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_READ]));
    expect((await remove({}, piece)).statusCode).toBe(401);
    expect((await remove(reader, piece)).statusCode).toBe(403);
    await call(headers, "POST", `/${id}/archive`);
    expect(reason(await remove(headers, piece))).toBe("campaign_archived");
  });
});

describe("deleting an email or a post (H53, #1420)", () => {
  it("takes a draft away and keeps its files", async () => {
    const { producer, headers, id, path, file, delivery } = await withDraft();
    expect((await remove(headers, path)).statusCode).toBe(204);
    expect((await call(headers, "GET", path)).statusCode).toBe(404);
    expect((await remove(headers, path)).statusCode).toBe(404);
    expect((await call(headers, "GET", `/${id}/assets/${file.id}`)).statusCode).toBe(200);
    const entries = await auditRows(delivery.id, "campaign_delivery");
    expect(entries).toMatchObject([
      {
        ...{ actor_id: producer, action: "deleted" },
        before: { campaignId: id, kind: "social", status: "draft", assetIds: [file.id] },
      },
    ]);
  });

  it("asks to cancel an approved one first", async () => {
    const { headers, path } = await withApproved();
    const refused = await remove(headers, path);
    expect(refused.statusCode).toBe(409);
    expect(reason(refused)).toBe("campaign_delivery_approved");
    await call(headers, "POST", `${path}/cancel`);
    expect((await remove(headers, path)).statusCode).toBe(204);
  });

  it("never deletes what is about to go out or already did", async () => {
    const { headers, path, deliveryId } = await scheduled();
    expect(reason(await remove(headers, path))).toBe("campaign_delivery_scheduled");
    expect(await count("campaign_deliveries")).toBe(1);
    expect(await auditRows(deliveryId, "campaign_delivery")).not.toContainEqual(
      expect.objectContaining({ action: "deleted" }),
    );
  });

  it("needs campaigns:write", async () => {
    const { approverHeaders, path } = await withDraft();
    expect((await remove(approverHeaders, path)).statusCode).toBe(403);
  });
});

describe("deleting a template (H53, #1420)", () => {
  it("takes all it has, and what was copied from it stays", async () => {
    const { producer, headers, id } = await withDraft();
    const copyOf = async (from: number, isTemplate: boolean): Promise<number> => {
      const res = await call(headers, "POST", `/${from}/copy`, { name: "Copy", isTemplate });
      expect(res.statusCode, res.body).toBe(201);
      return res.json().id;
    };
    const template = await copyOf(id, true);
    const used = await copyOf(template, false);
    expect(await storedKeys(template)).toHaveLength(1);

    expect((await remove(headers, `/${template}`)).statusCode).toBe(204);
    expect((await call(headers, "GET", `/${template}`)).statusCode).toBe(404);
    expect(await storedKeys(template)).toEqual([]);
    expect(await storedKeys(used)).toHaveLength(1);
    expect((await call(headers, "GET", `/${used}/deliveries`)).json().total).toBe(1);
    expect(await auditRows(template)).toMatchObject([
      { actor_id: producer, action: "deleted", before: { status: "active" } },
    ]);
  });

  it("lets a ready-made one be added again", async () => {
    const { headers } = await producerWithPiece();
    const add = async () => (await call(headers, "POST", "/starters/new_year")).json().id;
    const first = await add();
    await call(headers, "POST", `/${first}/archive`);
    expect((await remove(headers, `/${first}`)).statusCode).toBe(204);
    expect(await add()).not.toBe(first);
  });

  it("refuses a campaign, which keeps what went out", async () => {
    const { headers } = await producerWithPiece({ content: { es: notice() } });
    const { id } = await createCampaign(headers);
    const refused = await remove(headers, `/${id}`);
    expect(refused.statusCode).toBe(409);
    expect(reason(refused)).toBe("campaign_not_template");
  });
});
