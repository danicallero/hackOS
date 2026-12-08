import "./env.js";
import sharp from "sharp";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import { deleteObject } from "../../src/lib/storage.js";
import { asUser, buildTestApp, createUser, truncateAll } from "../helpers.js";
import { admitParticipant, setHackingWindow } from "./fixtures.js";

/** H16 photo-list fields and H19 invites addressed to diary contacts. */

let app: App;
let owner: number;
let keySeq = 0;
const PDF = Buffer.from("%PDF-1.7\n% test\n%%EOF\n");

beforeEach(async () => {
  await truncateAll();
  app ??= await buildTestApp();
  owner = await createUser();
  await admitParticipant(owner);
  await setHackingWindow(true);
  await pool.query(
    `INSERT INTO project_form_versions(template) VALUES('[{"key":"photos","kind":"images","required":true,"label":{"en":"Photos","es":"Fotos","gl":"Fotos"}}]')`,
  );
});
afterEach(async () => {
  const { rows } = await pool.query<{ object_key: string; thumbnail_key: string | null }>(
    "SELECT object_key, thumbnail_key FROM project_files",
  );
  for (const { object_key, thumbnail_key } of rows) {
    await deleteObject(object_key);
    if (thumbnail_key) await deleteObject(thumbnail_key);
  }
});
afterAll(async () => {
  await app?.close();
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});

async function create() {
  const r = await app.inject({
    method: "POST",
    url: "/api/me/projects",
    headers: asUser(owner),
    payload: { name: "Photo project" },
  });
  expect(r.statusCode, r.body).toBe(200);
  return r.json().id as number;
}

function upload(
  id: number,
  bytes: Buffer,
  filename: string,
  contentType: string,
  fieldKey = "photos",
) {
  const boundary = `----hackos-${crypto.randomUUID()}`;
  return app.inject({
    method: "POST",
    url: `/api/me/projects/${id}/uploads?fieldKey=${fieldKey}`,
    headers: {
      ...asUser(owner),
      "content-type": `multipart/form-data; boundary=${boundary}`,
      "idempotency-key": crypto.randomUUID(),
    },
    payload: Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`,
      ),
      bytes,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]),
  });
}

const png = (color: string) =>
  sharp({ create: { width: 8, height: 8, channels: 3, background: color } })
    .png()
    .toBuffer();

describe("Project photo fields (H16)", () => {
  it("stores several photos, lists them as files and submits", async () => {
    const id = await create();
    const first = await upload(id, await png("red"), "one.png", "image/png");
    const second = await upload(id, await png("blue"), "two.png", "image/png");
    expect(first.statusCode, first.body).toBe(200);
    expect(second.statusCode, second.body).toBe(200);
    const keys = [first.json().objectKey, second.json().objectKey];
    expect(first.json().thumbnailUrl).toContain("thumbnail=true");
    const save = await app.inject({
      method: "PUT",
      url: `/api/me/projects/${id}/draft`,
      headers: asUser(owner),
      payload: { responses: { photos: keys }, revision: 0 },
    });
    expect(save.statusCode, save.body).toBe(200);
    const project = await app.inject({ url: `/api/me/projects/${id}`, headers: asUser(owner) });
    expect(
      project
        .json()
        .files.map((file: { objectKey: string }) => file.objectKey)
        .sort(),
    ).toEqual([...keys].sort());
    const submit = await app.inject({
      method: "POST",
      url: `/api/me/projects/${id}/submit`,
      headers: asUser(owner),
    });
    expect(submit.statusCode, submit.body).toBe(200);
  });

  it("rejects uploads that are not photos for a photo field (H16)", async () => {
    const id = await create();
    const pdf = await upload(id, PDF, "doc.pdf", "application/pdf");
    expect(pdf.statusCode, pdf.body).toBe(400);
    const junk = await upload(id, Buffer.from("not an image"), "x.png", "image/png");
    expect(junk.statusCode, junk.body).toBe(400);
    const unknownField = await upload(id, await png("red"), "one.png", "image/png", "missing");
    expect(unknownField.statusCode, unknownField.body).toBe(400);
    const { rows } = await pool.query("SELECT 1 FROM project_files");
    expect(rows).toHaveLength(0);
  });

  it("applies a file field's allowed types and keeps PDFs without a thumbnail (H16)", async () => {
    await pool.query(
      `INSERT INTO project_form_versions(template) VALUES('[{"key":"deck","kind":"file","allowed_file_types":["application/pdf"],"label":{"en":"Deck","es":"Deck","gl":"Deck"}},{"key":"logo","kind":"file","allowed_file_types":[".png"],"label":{"en":"Logo","es":"Logo","gl":"Logo"}}]')`,
    );
    const id = await create();
    const image = await png("red");
    expect((await upload(id, image, "a.png", "image/png", "deck")).statusCode).toBe(400);
    const pdf = await upload(id, PDF, "deck.pdf", "application/pdf", "deck");
    expect(pdf.statusCode, pdf.body).toBe(200);
    expect(pdf.json()).toMatchObject({ mimeType: "application/pdf", thumbnailUrl: null });
    const logo = await upload(id, image, "logo.png", "image/png", "logo");
    expect(logo.statusCode, logo.body).toBe(200);
    expect((await upload(id, PDF, "x.pdf", "application/pdf", "logo")).statusCode).toBe(400);
  });

  it("serves the selected file variant only to readers allowed to see the draft (H16, H18)", async () => {
    const id = await create();
    const photo = await png("red");
    const uploaded = await upload(id, photo, "photo.png", "image/png");
    expect(uploaded.statusCode, uploaded.body).toBe(200);
    const file = uploaded.json();
    const saved = await app.inject({
      method: "PUT",
      url: `/api/me/projects/${id}/draft`,
      headers: asUser(owner),
      payload: { responses: { photos: [file.objectKey] }, revision: 0 },
    });
    expect(saved.statusCode, saved.body).toBe(200);

    const blocked = await app.inject({ url: file.thumbnailUrl });
    expect(blocked.statusCode).toBe(404);

    const original = await app.inject({
      url: `${file.url}&thumbnail=false`,
      headers: asUser(owner),
    });
    expect(original.statusCode, original.body).toBe(200);
    expect(original.headers["content-type"]).toBe("image/png");
    expect(original.rawPayload).toEqual(photo);

    const thumbnail = await app.inject({ url: file.thumbnailUrl, headers: asUser(owner) });
    expect(thumbnail.statusCode, thumbnail.body).toBe(200);
    expect(thumbnail.headers["content-type"]).toBe("image/webp");
  });

  it("refuses documents, foreign keys and lists over the limit", async () => {
    const id = await create();
    const pdf = await upload(id, PDF, "doc.pdf", "application/pdf");
    expect(pdf.statusCode).toBe(400);
    const foreign = await app.inject({
      method: "PUT",
      url: `/api/me/projects/${id}/draft`,
      headers: asUser(owner),
      payload: { responses: { photos: ["projects/999/x/y.png"] }, revision: 0 },
    });
    expect(foreign.statusCode).toBe(200);
    const submitForeign = await app.inject({
      method: "POST",
      url: `/api/me/projects/${id}/submit`,
      headers: asUser(owner),
    });
    expect(submitForeign.statusCode).toBe(400);
    await app.inject({
      method: "PUT",
      url: `/api/me/projects/${id}/draft`,
      headers: asUser(owner),
      payload: {
        responses: { photos: Array.from({ length: 11 }, (_, index) => `k${index}`) },
        revision: 1,
      },
    });
    const tooMany = await app.inject({
      method: "POST",
      url: `/api/me/projects/${id}/submit`,
      headers: asUser(owner),
    });
    expect(tooMany.statusCode).toBe(400);
  });

  it("application forms cannot define photo fields", async () => {
    const { createUserWithCapabilities } = await import("../helpers.js");
    const { CAPABILITIES } = await import("@hackos/shared/capabilities");
    const admin = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);
    const r = await app.inject({
      method: "POST",
      url: "/api/applications",
      headers: asUser(admin),
      payload: {
        name: "Form",
        template: [{ key: "p", kind: "images", label: { en: "P", es: "P", gl: "P" } }],
      },
    });
    expect(r.statusCode).toBe(400);
  });
});

describe("Invites to diary contacts (H19)", () => {
  async function invite(id: number, body: object) {
    return app.inject({
      method: "POST",
      url: `/api/me/projects/${id}/invites`,
      headers: { ...asUser(owner), "idempotency-key": `invite-${++keySeq}` },
      payload: body,
    });
  }

  it("invites a scanned contact by user id", async () => {
    const id = await create();
    const contact = await createUser();
    await admitParticipant(contact);
    await pool.query(`INSERT INTO diary_entries(owner_id,target_user_id) VALUES($1,$2)`, [
      owner,
      contact,
    ]);
    const r = await invite(id, { userId: contact });
    expect(r.statusCode, r.body).toBe(200);
    const { rows } = await pool.query(
      `SELECT status FROM submissions WHERE repo_id=$1 AND user_id=$2`,
      [id, contact],
    );
    expect(rows[0].status).toBe("invited");
  });

  it("answers 404 for a user id that is not a contact, and 400 for an empty body", async () => {
    const id = await create();
    const stranger = await createUser();
    await admitParticipant(stranger);
    expect((await invite(id, { userId: stranger })).statusCode).toBe(404);
    expect((await invite(id, {})).statusCode).toBe(400);
    const { rowCount } = await pool.query(`SELECT 1 FROM submissions WHERE user_id=$1`, [stranger]);
    expect(rowCount).toBe(0);
  });
});
