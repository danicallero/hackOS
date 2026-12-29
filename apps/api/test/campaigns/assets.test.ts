import "./env.js";
import { createHash, randomInt } from "node:crypto";
import {
  CompleteMultipartUploadCommand,
  DeleteObjectsCommand,
  S3Client,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pool } from "../../src/db/pool.js";
import { deletePrefix } from "../../src/lib/storage.js";
import { closeOld, scoped, setup } from "../edition-fixtures.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import {
  box,
  campaignFiles,
  ftyp,
  interceptStorage,
  MB,
  moov,
  mp4,
  png,
  storedKeys,
  unfinishedUploads,
} from "./files.js";
import {
  auditRows,
  campaignRequests,
  createEditor,
  reason,
  whileCampaignIsLocked,
} from "./fixtures.js";

const getApp = useTestApp();
const { call, createCampaign } = campaignRequests(getApp);
const { upload, uploaded, openUpload } = campaignFiles(getApp);

type Headers = Record<string, string>;

/** The database starts from scratch in every test, but the bucket keeps its files. */
beforeEach(async () => {
  await pool.query(`ALTER TABLE campaigns ALTER COLUMN id RESTART WITH ${randomInt(1e6, 2e9)}`);
});

afterEach(async () => {
  vi.restoreAllMocks();
  const { rows } = await pool.query<{ id: number }>("SELECT id FROM campaigns");
  for (const { id } of rows) await deletePrefix(`campaigns/${id}/`);
});

const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const video = (bytes: Buffer = mp4()) => ({ bytes, fileName: "clip.mp4", type: "video/mp4" });

async function editorWithCampaign() {
  const editor = await createEditor();
  const headers = asUser(editor);
  const { id } = await createCampaign(headers);
  return { editor, headers, id };
}

async function editorWithAsset() {
  const context = await editorWithCampaign();
  const asset = await uploaded(context.headers, context.id);
  return { ...context, asset, path: `/${context.id}/assets/${asset.id}` };
}

const assetCount = async () =>
  (await pool.query("SELECT count(*)::int AS n FROM campaign_assets")).rows[0].n;

async function expectNothingStored(campaignId: number) {
  expect(await assetCount()).toBe(0);
  expect(await storedKeys(campaignId)).toEqual([]);
}

async function pieceUsing(headers: Headers, campaignId: number, image: number) {
  const res = await call(headers, "POST", `/${campaignId}/pieces`, {
    name: "Poster",
    template: { id: "announcement", version: 1 },
    content: { es: { fields: {}, images: { photo: image } } },
  });
  expect(res.statusCode).toBe(201);
  return res.json().id as number;
}

describe("campaign uploads (H53, #1420)", () => {
  it("stores an image and gives back the same bytes", async () => {
    const { editor, headers, id } = await editorWithCampaign();
    await pool.query("UPDATE users SET name = 'Noa', surname = 'Example' WHERE id = $1", [editor]);
    const bytes = await png(64, 48);
    const res = await upload(headers, id, { bytes, fileName: "../Cartel final ñ.PNG" });
    expect(res.statusCode).toBe(201);
    const asset = res.json();
    expect(asset).toEqual({
      id: expect.any(Number),
      campaignId: id,
      origin: "uploaded",
      madeFrom: null,
      kind: "image",
      mimeType: "image/png",
      sizeBytes: bytes.length,
      width: 64,
      height: 48,
      durationMs: null,
      sha256: sha256(bytes),
      fileName: "Cartel final ñ.png",
      status: "active",
      author: { name: "Noa", surname: "Example" },
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
    const path = `/${id}/assets/${asset.id}`;
    expect((await call(headers, "GET", path)).json()).toEqual(asset);

    const file = await call(headers, "GET", `${path}/file`);
    expect(file.statusCode).toBe(200);
    expect(file.rawPayload.equals(bytes)).toBe(true);
    expect(file.headers).toMatchObject({
      "content-type": "image/png",
      "content-length": String(bytes.length),
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-store",
      "content-security-policy": "default-src 'none'; sandbox",
      "content-disposition":
        "attachment; filename=\"Cartel final _.png\"; filename*=UTF-8''Cartel%20final%20%C3%B1.png",
    });
    expect(await auditRows(asset.id, "campaign_asset")).toEqual([
      {
        actor_id: editor,
        action: "uploaded",
        before: null,
        after: { campaignId: id, status: "active", kind: "image", sizeBytes: bytes.length },
        changed_fields: ["campaignId", "kind", "sizeBytes", "status"],
      },
    ]);
  });

  it("stores a video with its size and duration, and serves it in ranges", async () => {
    const { headers, id } = await editorWithCampaign();
    const bytes = mp4();
    const asset = await uploaded(headers, id, video(bytes));
    expect(asset).toMatchObject({
      kind: "video",
      mimeType: "video/mp4",
      width: 640,
      height: 360,
      durationMs: 2500,
      sha256: sha256(bytes),
      fileName: "clip.mp4",
    });
    const size = bytes.length;
    const ranges: [string, number, string | undefined, Buffer][] = [
      ["bytes=0-9", 206, `bytes 0-9/${size}`, bytes.subarray(0, 10)],
      ["bytes=100-", 206, `bytes 100-${size - 1}/${size}`, bytes.subarray(100)],
      ["bytes=-20", 206, `bytes ${size - 20}-${size - 1}/${size}`, bytes.subarray(-20)],
      [`bytes=5-${size + 50}`, 206, `bytes 5-${size - 1}/${size}`, bytes.subarray(5)],
      [`bytes=${size}-`, 200, undefined, bytes],
      ["bytes=9-2", 200, undefined, bytes],
      ["bytes=-", 200, undefined, bytes],
      ["bytes=0-1,4-5", 200, undefined, bytes],
    ];
    for (const [range, status, contentRange, expected] of ranges) {
      const res = await call({ ...headers, range }, "GET", `/${id}/assets/${asset.id}/file`);
      expect(res.statusCode, range).toBe(status);
      expect(res.headers["content-range"], range).toBe(contentRange);
      expect(res.headers["content-length"], range).toBe(String(expected.length));
      expect(res.rawPayload.equals(expected), range).toBe(true);
    }
  });

  it("takes the type from the bytes and gives the name that extension", async () => {
    const { headers, id } = await editorWithCampaign();
    const image = sharp(await png(20, 10));
    const files: [Buffer, string, string, string][] = [
      [await image.clone().jpeg().toBuffer(), "page.html", "image/jpeg", "page.jpg"],
      [await image.clone().webp().toBuffer(), "v1.2", "image/webp", "v1.2.webp"],
      [await png(), "", "image/png", "image.png"],
      [mp4(), "..\\..\\<b>clip</b>\u202E.svg", "video/mp4", "b-.mp4"],
    ];
    for (const [bytes, fileName, mimeType, stored] of files) {
      const asset = await uploaded(headers, id, { bytes, fileName, type: "text/html" });
      expect(asset).toMatchObject({ mimeType, fileName: stored });
    }
  });

  it("gives a turned photo the size it is seen with", async () => {
    const { headers, id } = await editorWithCampaign();
    const bytes = await sharp(await png(40, 30))
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    expect(await uploaded(headers, id, { bytes })).toMatchObject({ width: 30, height: 40 });
  });

  it.each([
    "jpeg",
    "png",
    "webp",
  ] as const)("keeps nothing a camera wrote in a %s (H54)", async (format) => {
    const { headers, id } = await editorWithCampaign();
    const bytes = await sharp(await png(40, 30))
      .toFormat(format)
      .withIccProfile("p3")
      .withExif({ IFD0: { Make: "Example" }, IFD3: { GPSLatitude: "1/1 2/1 3/1" } })
      .withMetadata({ orientation: 6 })
      .toBuffer();
    expect((await sharp(bytes).metadata()).exif).toBeDefined();
    const asset = await uploaded(headers, id, { bytes });
    expect(asset).toMatchObject({ width: 30, height: 40 });
    expect(asset.mayCarryLocation).toBeUndefined();
    const file = await call(headers, "GET", `/${id}/assets/${asset.id}/file`);
    expect([asset.sizeBytes, asset.sha256]).toEqual([
      file.rawPayload.length,
      sha256(file.rawPayload),
    ]);
    const stored = await sharp(file.rawPayload).metadata();
    expect(stored).toMatchObject({ format, width: 30, height: 40, icc: expect.any(Buffer) });
    expect([stored.exif, stored.xmp, stored.iptc]).toEqual([undefined, undefined, undefined]);
  });

  it("keeps no comment of a JPEG, and one without any as it is (H54)", async () => {
    const { headers, id } = await editorWithCampaign();
    const plain = await sharp(await png(40, 30))
      .jpeg()
      .toBuffer();
    const text = Buffer.from("Ana Example, Rúa Falsa 1");
    const head = Buffer.from([0xff, 0xfe, 0, text.length + 2]);
    const commented = Buffer.concat([plain.subarray(0, 2), head, text, plain.subarray(2)]);
    const stored = async (bytes: Buffer) => {
      const asset = await uploaded(headers, id, { bytes });
      return (await call(headers, "GET", `/${id}/assets/${asset.id}/file`)).rawPayload;
    };
    const cleaned = await stored(commented);
    expect(cleaned.includes(text)).toBe(false);
    expect(await sharp(cleaned).metadata()).toMatchObject({
      format: "jpeg",
      width: 40,
      height: 30,
    });
    expect(await stored(plain)).toEqual(plain);
  });

  it("says that a video tells where it was taken (H54)", async () => {
    const { headers, id } = await editorWithCampaign();
    const placed = await uploaded(headers, id, { bytes: mp4({ hasPlace: true }) });
    expect(placed.mayCarryLocation).toBe(true);
    expect((await uploaded(headers, id, { bytes: mp4() })).mayCarryLocation).toBeUndefined();
  });

  it("refuses what is not one of its types, whatever it is called", async () => {
    const { headers, id } = await editorWithCampaign();
    const pngHead = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const files: [string, Buffer][] = [
      ["HTML", Buffer.from("<!doctype html><script>alert(1)</script>")],
      ["SVG", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')],
      ["a GIF", Buffer.from("GIF89a\x01\0\x01\0\0\0\0;", "latin1")],
      ["a PDF", Buffer.from("%PDF-1.7\n%%EOF")],
      ["QuickTime", Buffer.concat([ftyp("qt  "), moov()])],
      ["a HEIC photo", Buffer.concat([ftyp("heic", "mif1"), box("mdat", Buffer.alloc(20))])],
      ["an MP4 cut short", mp4().subarray(0, 3000)],
      ["an MP4 with only sound", mp4({ handler: "soun" })],
      ["HTML after a PNG signature", Buffer.concat([pngHead, Buffer.from("<html>")])],
      ["nothing", Buffer.alloc(0)],
    ];
    for (const [label, bytes] of files) {
      for (const file of [{ bytes }, video(bytes)]) {
        const res = await upload(headers, id, file);
        expect(res.statusCode, label).toBe(400);
        expect(reason(res), label).toBe("campaign_asset_unsupported");
      }
    }
    await expectNothingStored(id);
  });

  it("answers a client error when there is no file", async () => {
    const { headers, id } = await editorWithCampaign();
    const res = await call(headers, "POST", `/${id}/assets`, { file: "poster.png" });
    expect(res.statusCode).toBe(406);
  });

  it("takes an image of exactly 5 MB and refuses one byte more", async () => {
    const { headers, id } = await editorWithCampaign();
    const image = await png();
    const over = Buffer.concat([image, Buffer.alloc(5 * MB - image.length + 1)]);
    const refused = await upload(headers, id, { bytes: over });
    expect(refused.statusCode).toBe(413);
    expect(refused.json().error.details).toEqual({ code: "file_too_large", maxMb: 5 });
    await expectNothingStored(id);
    const asset = await uploaded(headers, id, { bytes: over.subarray(0, 5 * MB) });
    expect(asset.sizeBytes).toBe(5 * MB);
  });
});

describe("large and interrupted uploads (#1420)", () => {
  /** An MP4 of `size` bytes without building it whole. */
  async function sendVideo(headers: Headers, id: number, size: number, key: string) {
    const start = Buffer.concat([ftyp("isom"), moov()]);
    const header = Buffer.alloc(8);
    header.writeUInt32BE(size - start.length);
    header.write("mdat", 4);
    const connection = await openUpload(headers, id, { size, key });
    await connection.write(Buffer.concat([start, header]));
    const block = Buffer.alloc(MB);
    for (let left = size - start.length - 8; left > 0; left -= block.length) {
      await connection.write(block.subarray(0, Math.min(left, block.length)));
    }
    return connection.finish();
  }

  it("takes a video of exactly 100 MB in small parts and refuses one byte more", async () => {
    const { headers, id } = await editorWithCampaign();
    const sent = vi.spyOn(S3Client.prototype, "send");
    const over = await sendVideo(headers, id, 100 * MB + 1, "over");
    expect(over.statusCode).toBe(413);
    expect(reason(over)).toBe("file_too_large");
    await expectNothingStored(id);
    expect(await unfinishedUploads(id, "over")).toBe(0);

    sent.mockClear();
    const exact = await sendVideo(headers, id, 100 * MB, "exact");
    expect(exact.statusCode).toBe(201);
    expect(exact.json()).toMatchObject({ sizeBytes: 100 * MB, durationMs: 2500 });
    const parts = sent.mock.calls
      .map(([command]) => command as unknown)
      .filter((command) => command instanceof UploadPartCommand)
      .map((command) => (command.input.Body as Buffer).length);
    expect(parts.reduce((sum, length) => sum + length, 0)).toBe(100 * MB);
    expect(Math.max(...parts)).toBeLessThan(9 * MB);
  }, 60_000);

  it("stores nothing from an upload that is cut, and the same key works afterwards", async () => {
    const { headers, id } = await editorWithCampaign();
    const connection = await openUpload(headers, id, { size: 40 * MB, key: "cut" });
    await connection.write(mp4().subarray(0, 4500));
    await expect.poll(() => unfinishedUploads(id, "cut")).toBe(1);
    connection.cut();
    const pendingKeys = async () =>
      (await pool.query("SELECT 1 FROM idempotency_keys WHERE key = 'cut'")).rowCount;
    await expect.poll(pendingKeys).toBe(0);
    await expectNothingStored(id);
    expect(await unfinishedUploads(id, "cut")).toBe(0);

    await uploaded(headers, id, { ...video(), key: "cut" });
    expect(await storedKeys(id)).toHaveLength(1);
  });

  it("does not keep an image whose request ends too soon", async () => {
    const { headers, id } = await editorWithCampaign();
    const app = await getApp();
    const whole = await png(200, 200);
    const payload = Buffer.concat([
      Buffer.from('--x\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\n\r\n'),
      whole.subarray(0, whole.length - 20),
    ]);
    const res = await app.inject({
      method: "POST",
      url: `/api/campaigns/${id}/assets`,
      headers: { ...headers, "content-type": "multipart/form-data; boundary=x" },
      payload,
    });
    expect(res.statusCode).toBe(503);
    await expectNothingStored(id);
  });

  it("refuses a file that arrives after its campaign was archived", async () => {
    const { headers, id } = await editorWithCampaign();
    const bytes = mp4();
    const connection = await openUpload(headers, id, { size: bytes.length, key: "late" });
    await connection.write(bytes.subarray(0, 4500));
    await expect.poll(() => unfinishedUploads(id, "late")).toBe(1);
    expect((await call(headers, "POST", `/${id}/archive`)).statusCode).toBe(200);
    await connection.write(bytes.subarray(4500));
    const res = await connection.finish();
    expect(res.statusCode).toBe(409);
    expect(reason(res)).toBe("campaign_archived");
    await expectNothingStored(id);
    expect(await unfinishedUploads(id, "late")).toBe(0);
  });

  it("deletes the object when storage answers too late to record it", async () => {
    const { headers, id } = await editorWithCampaign();
    interceptStorage(CompleteMultipartUploadCommand, async (send) => {
      await send();
      throw new Error("timed out");
    });
    const res = await upload(headers, id, { bytes: await png() });
    expect(res.statusCode).toBe(503);
    await expectNothingStored(id);
  });
});

describe("repeated and simultaneous uploads (#1420)", () => {
  it("stores one file for a retried request", async () => {
    const { headers, id } = await editorWithCampaign();
    const file = { bytes: await png(), key: "again" };
    const first = await uploaded(headers, id, file);
    const second = await upload(headers, id, file);
    expect(second.statusCode).toBe(201);
    expect(second.headers["idempotency-replayed"]).toBe("true");
    expect(second.json()).toEqual(first);
    expect(await auditRows(first.id, "campaign_asset")).toHaveLength(1);
    expect(await storedKeys(id)).toHaveLength(1);
  });

  /** After 30 seconds a retry is let in even if the first request is still working. */
  async function besideItsRetry(headers: Headers, id: number, retry: Buffer, first: Buffer) {
    return whileCampaignIsLocked(id, 2, async () => {
      const original = upload(headers, id, { bytes: first, key: "slow" });
      const makeStale = async () =>
        (
          await pool.query(
            "UPDATE idempotency_keys SET created_at = now() - interval '1 minute' WHERE key = 'slow'",
          )
        ).rowCount;
      await expect.poll(makeStale).toBe(1);
      return Promise.all([original, upload(headers, id, { bytes: retry, key: "slow" })]);
    });
  }

  it("stores one file when a retry runs beside the first request", async () => {
    const { headers, id } = await editorWithCampaign();
    const bytes = await png();
    const results = await besideItsRetry(headers, id, bytes, bytes);
    expect(results.map((res) => res.statusCode)).toEqual([201, 201]);
    expect(results[0].json()).toEqual(results[1].json());
    expect(await assetCount()).toBe(1);
    expect(await storedKeys(id)).toHaveLength(1);
    expect(await unfinishedUploads(id, "slow")).toBe(0);
  });

  it("does not let a reused key replace another file", async () => {
    const { headers, id } = await editorWithCampaign();
    const results = await besideItsRetry(headers, id, await png(10, 10), await png(20, 20));
    const statuses = results.map((res) => res.statusCode);
    expect(statuses.toSorted((left, right) => left - right)).toEqual([201, 409]);
    const asset = results.find((res) => res.statusCode === 201)?.json();
    const file = await call(headers, "GET", `/${id}/assets/${asset.id}/file`);
    expect(sha256(file.rawPayload)).toBe(asset.sha256);
    expect(await assetCount()).toBe(1);
  });

  it("keeps two files uploaded at once", async () => {
    const { headers, id } = await editorWithCampaign();
    const files = await Promise.all([
      uploaded(headers, id, { bytes: await png(), key: "one" }),
      uploaded(headers, id, { ...video(), key: "two" }),
    ]);
    expect(new Set(files.map((file) => file.id)).size).toBe(2);
    expect(await storedKeys(id)).toHaveLength(2);
  });
});

describe("campaign files in use (H53, #1420)", () => {
  it("deletes an unused file with its object", async () => {
    const { editor, headers, id, asset, path } = await editorWithAsset();
    const other = await createCampaign(headers, "Another campaign");
    await pieceUsing(headers, other.id, asset.id);
    await pieceUsing(headers, id, asset.id + 1);

    expect((await call(headers, "DELETE", path)).statusCode).toBe(204);
    await expectNothingStored(id);
    for (const [method, url] of [
      ["GET", path],
      ["GET", `${path}/file`],
      ["DELETE", path],
    ] as const) {
      const res = await call(headers, method, url);
      expect(res.statusCode).toBe(404);
      expect(reason(res)).toBe("campaign_asset_not_found");
    }
    expect((await auditRows(asset.id, "campaign_asset")).at(-1)).toMatchObject({
      actor_id: editor,
      action: "deleted",
      before: { campaignId: id, status: "active", kind: "image" },
    });
  });

  it("only archives a file that an old version of a piece uses", async () => {
    const { headers, id, asset, path } = await editorWithAsset();
    const pieceId = await pieceUsing(headers, id, asset.id);
    const saved = await call(headers, "POST", `/${id}/pieces/${pieceId}/versions`, {
      basedOn: 1,
      templateVersion: 1,
      content: { es: { fields: { title: "No photo" }, images: {} } },
    });
    expect(saved.statusCode).toBe(201);

    const refused = await call(headers, "DELETE", path);
    expect(refused.statusCode).toBe(409);
    expect(reason(refused)).toBe("campaign_asset_in_use");
    for (let attempt = 0; attempt < 2; attempt += 1) {
      expect((await call(headers, "POST", `${path}/archive`)).json().status).toBe("archived");
    }
    expect((await call(headers, "GET", `${path}/file`)).statusCode).toBe(200);
    expect((await call(headers, "POST", `${path}/restore`)).json()).toMatchObject({
      status: "active",
      id: asset.id,
    });
    const actions = (await auditRows(asset.id, "campaign_asset")).map((row) => row.action);
    expect(actions).toEqual(["uploaded", "archived", "restored"]);
  });

  it("keeps the file when storage cannot delete it, and deletes it on a second try", async () => {
    const { headers, id, path } = await editorWithAsset();
    interceptStorage(DeleteObjectsCommand, () => Promise.reject(new Error("storage is down")));
    expect((await call(headers, "DELETE", path)).statusCode).toBe(503);
    vi.restoreAllMocks();
    expect((await call(headers, "GET", `${path}/file`)).statusCode).toBe(200);
    expect((await call(headers, "DELETE", path)).statusCode).toBe(204);
    await expectNothingStored(id);
  });

  it("pages in a stable order with a total, filtered by status, kind, origin and name", async () => {
    const { headers, id, asset } = await editorWithAsset();
    const other = await createCampaign(headers, "Another campaign");
    await uploaded(headers, other.id);
    const second = await uploaded(headers, id, { ...video(), fileName: "Canción_1.mp4" });
    // Same instant: only the id can break the tie.
    await pool.query("UPDATE campaign_assets SET created_at = '2026-12-01T10:00:00Z'");
    await call(headers, "POST", `/${id}/assets/${asset.id}/archive`);
    const page = async (query = "") => {
      const body = (await call(headers, "GET", `/${id}/assets${query}`)).json();
      return { ids: body.items.map((item: { id: number }) => item.id), total: body.total };
    };
    expect(await page()).toEqual({ ids: [second.id, asset.id], total: 2 });
    expect(await page("?limit=1&offset=1")).toEqual({ ids: [asset.id], total: 2 });
    expect(await page("?status=active")).toEqual({ ids: [second.id], total: 1 });
    expect(await page("?status=archived")).toEqual({ ids: [asset.id], total: 1 });
    expect(await page("?kind=video")).toEqual({ ids: [second.id], total: 1 });
    expect(await page("?kind=image&status=active")).toEqual({ ids: [], total: 0 });
    expect(await page("?origin=uploaded")).toEqual({ ids: [second.id, asset.id], total: 2 });
    expect(await page("?origin=generated")).toEqual({ ids: [], total: 0 });
    expect(await page("?q=cancion")).toEqual({ ids: [second.id], total: 1 });
    expect(await page("?q=_")).toEqual({ ids: [second.id], total: 1 });
    expect(await page("?q=%25")).toEqual({ ids: [], total: 0 });
  });
});

/** Every route that names an asset, as the caller would use it. */
const everyUse = async (headers: Headers, path: string) => [
  await call(headers, "GET", path),
  await call(headers, "GET", `${path}/file`),
  await call(headers, "POST", `${path}/archive`),
  await call(headers, "POST", `${path}/restore`),
  await call(headers, "DELETE", path),
];

describe("campaign files out of reach (H54, #1420)", () => {
  it("needs the exact capability for reading and for each mutation", async () => {
    const { id, path } = await editorWithAsset();
    const reader = asUser(await createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_READ]));
    const writer = asUser(await createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_WRITE]));
    for (const url of [`/${id}/assets`, path, `${path}/file`]) {
      expect((await call({}, "GET", url)).statusCode).toBe(401);
      expect((await call(writer, "GET", url)).statusCode).toBe(403);
      expect((await call(reader, "GET", url)).statusCode).toBe(200);
    }
    const bytes = await png();
    for (const [caller, status] of [
      [{}, 401],
      [reader, 403],
    ] as const) {
      const attempts = [
        await upload(caller, id, { bytes }),
        await call(caller, "POST", `${path}/archive`),
        await call(caller, "POST", `${path}/restore`),
        await call(caller, "DELETE", path),
      ];
      for (const res of attempts) expect(res.statusCode).toBe(status);
    }
    expect(await assetCount()).toBe(1);
  });

  it("does not find a file through another campaign", async () => {
    const { headers, id, asset } = await editorWithAsset();
    const other = await createCampaign(headers, "Another campaign");
    for (const res of await everyUse(headers, `/${other.id}/assets/${asset.id}`)) {
      expect(res.statusCode).toBe(404);
      expect(reason(res)).toBe("campaign_asset_not_found");
    }
    expect(await storedKeys(id)).toHaveLength(1);
  });

  it("does not find another edition's files or add to its campaigns", async () => {
    const { admin } = await setup();
    const there = scoped(admin, "e2");
    const { id } = await createCampaign(there);
    const asset = await uploaded(there, id);
    const { rows } = await pool.query("SELECT event_key FROM campaign_assets");
    expect(rows).toEqual([{ event_key: "e2" }]);
    const here = scoped(admin);
    const attempts = [
      ...(await everyUse(here, `/${id}/assets/${asset.id}`)),
      await call(here, "GET", `/${id}/assets`),
      await upload(here, id, { bytes: await png() }),
    ];
    for (const res of attempts) {
      expect(res.statusCode).toBe(404);
      expect(reason(res)).toBe("campaign_not_found");
    }
    expect(await assetCount()).toBe(1);
  });

  it("takes the edition in the address only for the file, with the same checks", async () => {
    const { admin } = await setup();
    const { id } = await createCampaign(scoped(admin, "e2"));
    const asset = await uploaded(scoped(admin, "e2"), id);
    const path = `/${id}/assets/${asset.id}`;
    const status = async (headers: Headers, url: string) =>
      (await call(headers, "GET", url)).statusCode;
    expect(await status(asUser(admin), `${path}/file`)).toBe(404);
    expect(await status(asUser(admin), `${path}/file?edition=e2`)).toBe(200);
    expect(await status(asUser(admin), `${path}/file?edition=NOT%20ONE`)).toBe(400);
    expect(await status(asUser(admin), `${path}?edition=e2`)).toBe(404);
    const reader = asUser(await createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_READ]));
    await pool.query("UPDATE user_roles SET event_key = 'old' WHERE user_id <> $1", [admin]);
    expect(await status(reader, `${path}/file?edition=e2`)).toBe(403);
  });

  it("refuses every change in an archived campaign and still serves its files", async () => {
    const { headers, id, path } = await editorWithAsset();
    await call(headers, "POST", `/${id}/archive`);
    const writes = [
      await upload(headers, id, { bytes: await png() }),
      await call(headers, "POST", `${path}/archive`),
      await call(headers, "POST", `${path}/restore`),
      await call(headers, "DELETE", path),
    ];
    for (const res of writes) {
      expect(res.statusCode).toBe(409);
      expect(reason(res)).toBe("campaign_archived");
    }
    expect((await call(headers, "GET", `${path}/file`)).statusCode).toBe(200);
    expect(await storedKeys(id)).toHaveLength(1);
  });

  it("keeps a closed edition's files readable and frozen", async () => {
    await setup();
    const editor = await createEditor();
    await pool.query("UPDATE user_roles SET event_key = 'old' WHERE user_id = $1", [editor]);
    const old = scoped(editor, "old");
    const { id } = await createCampaign(old);
    const asset = await uploaded(old, id);
    await closeOld();
    const path = `/${id}/assets/${asset.id}`;
    expect((await call(old, "GET", `${path}/file`)).statusCode).toBe(200);
    for (const res of [
      await upload(old, id, { bytes: await png() }),
      await call(old, "DELETE", path),
    ]) {
      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe("edition_closed");
    }
    await expect(pool.query("DELETE FROM campaign_assets")).rejects.toMatchObject({
      code: "HKE01",
    });
  });

  it("keeps review accounts and organizers out of each other's files", async () => {
    const { headers, id, path } = await editorWithAsset();
    const reviewer = await createEditor();
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [reviewer]);
    const synthetic = await createCampaign(asUser(reviewer), "Synthetic");
    const theirs = await uploaded(asUser(reviewer), synthetic.id);
    for (const [caller, campaignId, foreign] of [
      [asUser(reviewer), id, path],
      [headers, synthetic.id, `/${synthetic.id}/assets/${theirs.id}`],
    ] as const) {
      expect((await call(caller, "GET", `/${campaignId}/assets`)).statusCode).toBe(404);
      expect((await upload(caller, campaignId, { bytes: await png() })).statusCode).toBe(404);
      for (const res of await everyUse(caller, foreign)) expect(res.statusCode).toBe(404);
    }
  });
});

describe("campaign files and account removal (H54, #1420)", () => {
  async function removal() {
    const { runAccountRemoval } = await import("../../src/modules/account-removal/removal.js");
    const admin = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    const remove = (targetId: number) =>
      runAccountRemoval({ targetId, actorId: admin, source: "admin", scheduleRetry: false });
    return { admin, remove };
  }

  async function reviewerWithAsset() {
    const context = await editorWithAsset();
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [context.editor]);
    return context;
  }

  it("clears the author while the account is being removed, before its row goes", async () => {
    const { withTransaction } = await import("../../src/db/pool.js");
    const { scrubRelationships } = await import("../../src/modules/account-removal/scrub.js");
    const { editor } = await editorWithAsset();
    await withTransaction((client) => scrubRelationships(client, { id: editor } as never));
    const { rows } = await pool.query("SELECT created_by FROM campaign_assets");
    expect(rows).toEqual([{ created_by: null }]);
  });

  it("keeps an organizer's files without their name", async () => {
    const { admin, remove } = await removal();
    const { editor, id, asset, path } = await editorWithAsset();
    await remove(editor);
    expect((await call(asUser(admin), "GET", path)).json()).toEqual({
      ...asset,
      author: null,
      updatedAt: expect.any(String),
    });
    expect((await call(asUser(admin), "GET", `${path}/file`)).statusCode).toBe(200);
    expect(await storedKeys(id)).toHaveLength(1);
  });

  it("leaves no object behind when a review account's campaigns are deleted", async () => {
    const { remove } = await removal();
    const { editor, headers, id } = await reviewerWithAsset();
    await uploaded(headers, id, video());
    expect(await storedKeys(id)).toHaveLength(2);
    await remove(editor);
    await expectNothingStored(id);
  });

  it("does not finish removing a review account while storage fails", async () => {
    const { remove } = await removal();
    const { editor, id } = await reviewerWithAsset();
    interceptStorage(DeleteObjectsCommand, () => Promise.reject(new Error("storage is down")));
    await expect(remove(editor)).rejects.toMatchObject({
      details: { code: "removal_storage_pending" },
    });
    vi.restoreAllMocks();
    expect(await assetCount()).toBe(1);
    await remove(editor);
    await expectNothingStored(id);
  });
});
