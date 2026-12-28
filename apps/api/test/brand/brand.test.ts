import "../campaigns/env.js";
import { DeleteObjectsCommand } from "@aws-sdk/client-s3";
import { BRAND_FILE_MAX_MB, type BrandFile } from "@hackos/shared/brand";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { pool } from "../../src/db/pool.js";
import { deleteObject, objectExists } from "../../src/lib/storage.js";
import { interceptStorage, png } from "../campaigns/files.js";
import { auditRows, reason } from "../campaigns/fixtures.js";
import { closeOld, scoped, setup } from "../edition-fixtures.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

const getApp = useTestApp();
type Headers = Record<string, string>;

/** The database starts from scratch in every test, but the bucket keeps its files. */
afterEach(async () => {
  vi.restoreAllMocks();
  for (const key of await storageKeys()) await deleteObject(key);
});

async function storageKeys(): Promise<string[]> {
  const { rows } = await pool.query("SELECT storage_key FROM edition_brand_files ORDER BY slot");
  return rows.map(({ storage_key: key }) => key);
}

const manager = async () => asUser(await createUserWithCapabilities([CAPABILITIES.BRAND_MANAGE]));

const LOGO = "logos.horizontal-navy";
const EMILIA = "characters.emilia";
const svg = (body = "", viewBox = "0 0 2004.75 306.68") =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>`);
const NAVY = svg('<path fill="#030846" d="M0 0h9v9z"/>');
const CREAM = svg('<path fill="#fafafa" d="M0 0h9v9z"/>');

async function put(headers: Headers, slot: string, bytes: Buffer, key?: string) {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(bytes)]), "anything.bin");
  const app = await getApp();
  return app.inject({
    method: "PUT",
    url: `/api/brand/files/${slot}`,
    headers: { ...headers, ...(key && { "idempotency-key": key }) },
    payload: form,
  });
}

async function call(headers: Headers, method: "GET" | "DELETE", path = "") {
  const app = await getApp();
  return app.inject({ method, url: `/api/brand/files${path}`, headers });
}

const listed = async (headers: Headers): Promise<BrandFile[]> =>
  (await call(headers, "GET")).json().items;

describe("an edition's brand files (#2138, H53)", () => {
  it("stores a logo and gives it back, also by the address of an image", async () => {
    const headers = await manager();
    const res = await put(headers, LOGO, NAVY);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      slot: LOGO,
      mimeType: "image/svg+xml",
      sizeBytes: expect.any(Number),
      width: 2004.75,
      height: 306.68,
      sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
      updatedAt: expect.any(String),
    });
    expect(await listed(headers)).toEqual([res.json()]);

    const file = await call(headers, "GET", `/${LOGO}?v=${res.json().sha256}`);
    expect(file.body).toContain('fill="#030846"');
    expect(file.headers).toMatchObject({
      "content-type": "image/svg+xml",
      "x-content-type-options": "nosniff",
      "content-security-policy": expect.stringMatching(/default-src 'none'.*sandbox/),
      "cache-control": "private, no-store",
    });
  });

  it("replaces a file, removes the old one and says so in the audit", async () => {
    const headers = await manager();
    const first = (await put(headers, LOGO, NAVY)).json();
    const [old] = await storageKeys();
    const second = (await put(headers, LOGO, CREAM)).json();
    expect(second.sha256).not.toBe(first.sha256);
    expect(await listed(headers)).toEqual([second]);
    const [now] = await storageKeys();
    expect(now).not.toBe(old);
    expect(await objectExists(old as string)).toBe(false);
    expect(await objectExists(now as string)).toBe(true);
    expect(await auditRows(LOGO, "brand_file")).toMatchObject([
      { action: "uploaded", after: { slot: LOGO, sha256: first.sha256 } },
      { action: "replaced", before: { sha256: first.sha256 }, after: { sha256: second.sha256 } },
    ]);
  });

  it("changes nothing when the same file comes again, with or without its key", async () => {
    const headers = await manager();
    const first = (await put(headers, LOGO, NAVY, "one")).json();
    const keys = await storageKeys();
    expect((await put(headers, LOGO, NAVY, "one")).json()).toEqual(first);
    expect((await put(headers, LOGO, NAVY)).json()).toEqual(first);
    expect(await storageKeys()).toEqual(keys);
    expect(await auditRows(LOGO, "brand_file")).toHaveLength(1);
  });

  it("keeps one file when two people change the same slot at once", async () => {
    const people = [await manager(), await manager()];
    const answers = await Promise.all([
      put(people[0] as Headers, LOGO, NAVY),
      put(people[1] as Headers, LOGO, CREAM),
    ]);
    expect(answers.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
    const [kept] = await listed(people[0] as Headers);
    const rows = await auditRows(LOGO, "brand_file");
    expect(rows.map(({ action }) => action)).toEqual(["uploaded", "replaced"]);
    expect(rows[1].after.sha256).toBe(kept?.sha256);
  });

  it("deletes a file once", async () => {
    const headers = await manager();
    await put(headers, LOGO, NAVY);
    const [key] = await storageKeys();
    expect((await call(headers, "DELETE", `/${LOGO}`)).statusCode).toBe(204);
    expect(await objectExists(key as string)).toBe(false);
    expect(await listed(headers)).toEqual([]);
    for (const method of ["GET", "DELETE"] as const) {
      const again = await call(headers, method, `/${LOGO}`);
      expect([again.statusCode, reason(again)]).toEqual([404, "brand_file_not_found"]);
    }
  });

  it("stores a PNG without what its editor wrote in it", async () => {
    const headers = await manager();
    const plain = await png(559, 1331);
    const signed = await sharp(plain)
      .withExif({ IFD0: { Artist: "Somebody" } })
      .png()
      .toBuffer();
    const res = await put(headers, EMILIA, signed);
    expect(res.json()).toMatchObject({ mimeType: "image/png", width: 559, height: 1331 });
    const { rawPayload } = await call(headers, "GET", `/${EMILIA}`);
    expect((await sharp(rawPayload).metadata()).exif).toBeUndefined();
  });
});

describe("what does not fit in a slot (#2138)", () => {
  it.each([
    ["a text", Buffer.from("hello")],
    ["a page", Buffer.from("<html><body/></html>")],
    ["an SVG cut halfway", NAVY.subarray(0, 100)],
    ["a PNG with only its signature", Buffer.from("\x89PNG\r\n\x1a\n", "latin1")],
  ])("refuses %s", async (_name, bytes) => {
    const headers = await manager();
    const res = await put(headers, LOGO, bytes);
    expect([res.statusCode, reason(res)]).toEqual([400, "brand_file_unsupported"]);
    expect(await listed(headers)).toEqual([]);
  });

  it("says that an SVG uses something from outside it", async () => {
    const res = await put(await manager(), LOGO, svg("<style>@import '//example.com';</style>"));
    expect([res.statusCode, reason(res)]).toEqual([400, "brand_file_reaches_out"]);
  });

  it("refuses a JPEG, which has no transparency", async () => {
    const jpeg = await sharp(await png(559, 1331))
      .jpeg()
      .toBuffer();
    const res = await put(await manager(), EMILIA, jpeg);
    expect(reason(res)).toBe("brand_file_unsupported");
  });

  it("says the proportions and the least size", async () => {
    const headers = await manager();
    const square = await put(headers, EMILIA, await png(1331, 1331));
    expect(square.statusCode).toBe(400);
    expect(square.json().error.details).toMatchObject({
      code: "brand_file_proportions",
      width: 559,
      height: 1331,
    });
    const small = await put(headers, EMILIA, await png(280, 666));
    expect(small.json().error.details).toMatchObject({ code: "brand_file_too_small", width: 559 });
    expect((await put(headers, EMILIA, await png(1118, 2662))).statusCode).toBe(200);
  });

  it("refuses a file over the limit and a slot that does not exist", async () => {
    const headers = await manager();
    const heavy = await put(headers, LOGO, Buffer.alloc(BRAND_FILE_MAX_MB * 1024 * 1024 + 1));
    expect([heavy.statusCode, reason(heavy)]).toEqual([413, "file_too_large"]);
    expect((await put(headers, "logos.other", NAVY)).statusCode).toBe(400);
  });
});

describe("whose brand it is (#2138, H8)", () => {
  it("needs its own permission", async () => {
    const director = asUser(await createUserWithCapabilities([CAPABILITIES.EVENT_MANAGE]));
    expect((await call(director, "GET")).statusCode).toBe(403);
    expect((await put(director, LOGO, NAVY)).statusCode).toBe(403);
    expect((await call(director, "DELETE", `/${LOGO}`)).statusCode).toBe(403);
    expect((await call({}, "GET")).statusCode).toBe(401);
  });

  it("keeps each edition's files apart", async () => {
    const { admin } = await setup();
    const [current, other] = [scoped(admin), scoped(admin, "e2")];
    const mine = (await put(current, LOGO, NAVY)).json();
    expect(await listed(other)).toEqual([]);
    expect((await call(other, "GET", `/${LOGO}`)).statusCode).toBe(404);
    expect((await call(current, "GET", `/${LOGO}?edition=e2`)).statusCode).toBe(404);
    await put(other, LOGO, CREAM);
    expect((await call(other, "DELETE", `/${LOGO}`)).statusCode).toBe(204);
    expect(await listed(current)).toEqual([mine]);
  });

  it("does not change in a closed edition", async () => {
    await setup();
    const id = await createUserWithCapabilities([CAPABILITIES.BRAND_MANAGE]);
    await pool.query("UPDATE user_roles SET event_key = 'old' WHERE user_id = $1", [id]);
    const old = scoped(id, "old");
    const file = (await put(old, LOGO, NAVY)).json();
    const keys = await storageKeys();
    await closeOld();
    for (const res of [
      await put(old, LOGO, CREAM),
      await put(old, EMILIA, await png(559, 1331)),
      await call(old, "DELETE", `/${LOGO}`),
    ]) {
      expect([res.statusCode, res.json().error.code]).toEqual([409, "edition_closed"]);
    }
    expect([await listed(old), await storageKeys()]).toEqual([[file], keys]);
  });
});

it("still replaces a file when the old one cannot be deleted (#2138)", async () => {
  const headers = await manager();
  await put(headers, LOGO, NAVY);
  const [old] = await storageKeys();
  interceptStorage(DeleteObjectsCommand, () => Promise.reject(new Error("storage is down")));
  const res = await put(headers, LOGO, CREAM);
  vi.restoreAllMocks();
  expect(res.statusCode).toBe(200);
  expect(await listed(headers)).toEqual([res.json()]);
  await deleteObject(old as string);
});
