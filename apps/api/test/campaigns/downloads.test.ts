import "./env.js";
import { once } from "node:events";
import { type IncomingMessage, request } from "node:http";
import { Readable } from "node:stream";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import type { CampaignAsset } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it, vi } from "vitest";
import { pool } from "../../src/db/pool.js";
import { deletePrefix } from "../../src/lib/storage.js";
import { uniqueFileNames } from "../../src/modules/campaigns/asset-zip.js";
import { scoped, setup } from "../edition-fixtures.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { readZipEntries, readZipMethods } from "../zip-methods.js";
import { box, campaignFiles, ftyp, interceptStorage, MB, moov, mp4, png } from "./files.js";
import { createEditor, reason } from "./fixtures.js";
import { type Headers, renderWorld, work } from "./render-fixtures.js";

const getApp = useTestApp();
const world = renderWorld(getApp);
const { call, createCampaign, producerWithPiece, asked } = world;
const { uploaded } = campaignFiles(getApp);

const zipPath = (campaignId: number, ids: readonly (number | string)[]) =>
  `/${campaignId}/assets/files.zip?ids=${ids.join(",")}`;
const idsOf = (assets: readonly CampaignAsset[]) => assets.map(({ id }) => id);

async function campaignWith(files: { bytes: Buffer; fileName?: string }[]) {
  const headers = asUser(await createEditor());
  const { id } = await createCampaign(headers, "Últimas plazas: día 1/2");
  const assets: CampaignAsset[] = [];
  for (const file of files) assets.push(await uploaded(headers, id, file));
  return { headers, id, assets, zip: zipPath(id, idsOf(assets)) };
}

const storageReads = (spy: { mock: { calls: unknown[][] } }) =>
  spy.mock.calls.filter(([command]) => command instanceof GetObjectCommand).length;

describe("campaign ZIP (#1420)", () => {
  it("carries every chosen file untouched, archived ones too, each with its own name", async () => {
    const files = [
      { bytes: await png(10, 10), fileName: "Cartel ñ.png" },
      { bytes: await png(20, 20), fileName: "cartel Ñ.png" },
      { bytes: mp4(), fileName: "clip.mp4" },
    ];
    const { headers, id, assets, zip } = await campaignWith(files);
    await call(headers, "POST", `/${id}/assets/${assets[2]?.id}/archive`);
    const res = await call(headers, "GET", `${zip},${assets[0]?.id}`);
    expect(res.statusCode).toBe(200);
    expect(res.headers).toMatchObject({
      "content-type": "application/zip",
      "cache-control": "private, no-store",
      "content-disposition":
        "attachment; filename=\"_ltimas plazas- d_a 1-2.zip\"; filename*=UTF-8''%C3%9Altimas%20plazas-%20d%C3%ADa%201-2.zip",
    });
    const entries = await readZipEntries(res.rawPayload);
    expect(entries).toEqual({
      "clip.mp4": files[2]?.bytes,
      "cartel Ñ.png": files[1]?.bytes,
      "Cartel ñ (2).png": files[0]?.bytes,
    });
    expect(new Set(Object.values(await readZipMethods(res.rawPayload)))).toEqual(new Set([0]));
  });

  it("never gives two files the same name, whatever they are called", () => {
    const names = ["a.png", "A.png", "a (2).png", "a.png", "a.mp4"];
    expect(uniqueFileNames(names.map((fileName) => ({ fileName })))).toEqual([
      "a.png",
      "A (2).png",
      "a (2) (2).png",
      "a (3).png",
      "a.mp4",
    ]);
  });

  it("refuses more than 50 files or 500 MB without asking storage for any", async () => {
    const { headers, id, zip } = await campaignWith(Array(6).fill({ bytes: mp4() }));
    const limit = { code: "campaign_download_limit", maxFiles: 50, maxMb: 500 };
    const read = vi.spyOn(S3Client.prototype, "send");
    const many = await call(
      headers,
      "GET",
      zipPath(
        id,
        [...Array(51).keys()].map((n) => n + 1),
      ),
    );
    expect(many.statusCode).toBe(400);
    expect(many.json().error.details).toEqual(limit);

    await pool.query("UPDATE campaign_assets SET size_bytes = $1", [100 * MB]);
    const heavy = await call(headers, "GET", zip);
    expect(heavy.statusCode).toBe(400);
    expect(heavy.json().error.details).toEqual(limit);
    expect(read).not.toHaveBeenCalled();
  });

  it("names the files that are not there and sends none", async () => {
    const image = { bytes: await png() };
    const { headers, id, assets, zip } = await campaignWith([image, image]);
    const other = await createCampaign(headers, "Another campaign");
    const foreign = await uploaded(headers, other.id);
    const refused = await call(headers, "GET", `${zip},${foreign.id}`);
    expect(refused.statusCode).toBe(404);
    const details = { code: "campaign_asset_not_found" };
    expect(refused.json().error.details).toEqual({ ...details, assetIds: [foreign.id] });

    const { rows } = await pool.query("SELECT storage_key FROM campaign_assets WHERE id = $1", [
      assets[1]?.id,
    ]);
    await deletePrefix(rows[0].storage_key);
    const lost = await call(headers, "GET", zip);
    expect(lost.statusCode).toBe(404);
    expect(lost.json().error.details).toEqual({ ...details, assetIds: [assets[1]?.id] });

    for (const ids of [[], ["x"], [0], [1.5], ["1;2"], [2 ** 31]]) {
      expect((await call(headers, "GET", zipPath(id, ids))).statusCode, String(ids)).toBe(400);
    }
  });

  it("needs permission to read that campaign, in its edition", async () => {
    const { headers, id, zip } = await campaignWith([{ bytes: await png() }]);
    const writer = asUser(await createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_WRITE]));
    const reviewer = await createEditor();
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [reviewer]);
    expect((await call({}, "GET", zip)).statusCode).toBe(401);
    expect((await call(writer, "GET", zip)).statusCode).toBe(403);
    expect((await call(asUser(reviewer), "GET", zip)).statusCode).toBe(404);
    expect((await call(headers, "POST", `/${id}/archive`)).statusCode).toBe(200);
    expect((await call(headers, "GET", zip)).statusCode).toBe(200);
  });

  it("does not reach another edition's campaign", async () => {
    const { admin } = await setup();
    const there = scoped(admin, "e2");
    const { id } = await createCampaign(there);
    const { id: assetId } = await uploaded(there, id);
    expect((await call(there, "GET", zipPath(id, [assetId]))).statusCode).toBe(200);
    const refused = await call(scoped(admin), "GET", zipPath(id, [assetId]));
    expect(refused.statusCode).toBe(404);
    expect(reason(refused)).toBe("campaign_not_found");
  });
});

/** A real connection, to read a ZIP little by little or leave halfway. */
async function openZip(headers: Headers, path: string) {
  const app = await getApp();
  if (!app.server.listening) await app.listen({ host: "127.0.0.1", port: 0 });
  const { port } = app.server.address() as { port: number };
  const req = request({ host: "127.0.0.1", port, path: `/api/campaigns${path}`, headers });
  req.end();
  const [response] = (await once(req, "response")) as [IncomingMessage];
  return response;
}

const bigVideo = () => Buffer.concat([ftyp("isom"), moov(), box("mdat", Buffer.alloc(30 * MB, 7))]);

describe("a ZIP on the way (#1420)", () => {
  it("reads one file at a time, and stops when the person leaves", async () => {
    const { headers, zip } = await campaignWith([{ bytes: bigVideo() }, { bytes: bigVideo() }]);
    const bodies: Readable[] = [];
    const storage = interceptStorage(GetObjectCommand, async (send) => {
      const object = (await send()) as { Body: Readable };
      bodies.push(object.Body);
      return object;
    });
    const response = await openZip(headers, zip);
    expect(response.statusCode).toBe(200);
    await once(response, "readable");
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(storageReads(storage)).toBe(1);
    expect(bodies[0]?.destroyed).toBe(false);

    response.destroy();
    await expect.poll(() => bodies[0]?.destroyed).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(storageReads(storage)).toBe(1);
  }, 30_000);

  it("cuts the connection when storage fails, so half a ZIP is not taken for a whole one", async () => {
    const image = { bytes: await png() };
    const { headers, zip } = await campaignWith([image, image]);
    const broken = () =>
      Readable.from(
        (async function* () {
          yield Buffer.alloc(1000);
          throw new Error("storage is down");
        })(),
      );
    for (const fail of [
      () => Promise.reject(new Error("no storage")),
      () => ({ Body: broken() }),
    ]) {
      let reads = 0;
      interceptStorage(GetObjectCommand, (send) => {
        reads += 1;
        return reads === 1 ? send() : Promise.resolve().then(fail);
      });
      const response = await openZip(headers, zip);
      expect(response.statusCode).toBe(200);
      response.resume();
      await expect(once(response, "end")).rejects.toThrow("aborted");
      vi.restoreAllMocks();
    }
  });
});

describe("where a generated file comes from (H53, #1420)", () => {
  it("says its piece, version, language and format, wherever the file is read", async () => {
    const { headers, id, piece } = await producerWithPiece({ name: "Aviso de aula" });
    await asked(headers, piece, { languages: ["gl"], formats: ["story"], outputs: ["png"] });
    await work();
    await uploaded(headers, id);
    const list = async (query: string) =>
      (await call(headers, "GET", `/${id}/assets?${query}`)).json();
    const { items, total } = await list("origin=generated");
    expect(total).toBe(1);
    expect(items[0]).toMatchObject({
      origin: "generated",
      madeFrom: {
        pieceId: Number(piece.split("/").at(-1)),
        ...{ pieceName: "Aviso de aula", version: 1, language: "gl", format: "story" },
      },
    });
    const path = `/${id}/assets/${items[0].id}`;
    expect((await call(headers, "GET", path)).json()).toEqual(items[0]);
    const archived = (await call(headers, "POST", `${path}/archive`)).json();
    expect(archived.madeFrom).toEqual(items[0].madeFrom);

    await pool.query("UPDATE campaign_pieces SET name = 'Peche'");
    expect((await list("q=peche")).items).toMatchObject([{ madeFrom: { pieceName: "Peche" } }]);
    expect((await list("origin=uploaded")).items).toMatchObject([{ madeFrom: null }]);
  });
});
