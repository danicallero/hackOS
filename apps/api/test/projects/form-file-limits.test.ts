import "./env.js";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { deleteObject } from "../../src/lib/storage.js";
import type { TemplateField } from "../../src/modules/applications/schemas.js";
import { createApplication, createResponse } from "../applications/fixtures.js";
import { asUser, createUser, useTestApp } from "../helpers.js";
import { admitParticipant, setHackingWindow } from "./fixtures.js";

/** Form file fields refuse an oversize file with the limit that applied (H12, H16). */

const getApp = useTestApp();
const MB = 1024 * 1024;
const stored: string[] = [];
let userId: number;

beforeEach(async () => {
  userId = await createUser();
});

afterEach(async () => {
  for (const key of stored.splice(0)) await deleteObject(key);
});

const fileField = (maxMb?: number): TemplateField => ({
  key: "doc",
  label: { en: "Doc", es: "Doc", gl: "Doc" },
  kind: "file",
  required: false,
  allowed_file_types: [".pdf"],
  max_file_size_mb: maxMb,
});

async function applicationUrl(maxMb?: number): Promise<string> {
  const applicationId = await createApplication({ template: [fileField(maxMb)] });
  await createResponse(userId, applicationId);
  return `/api/applications/${applicationId}/upload/doc`;
}

async function projectUrl(maxMb?: number): Promise<string> {
  await admitParticipant(userId);
  await setHackingWindow(true);
  await pool.query("INSERT INTO project_form_versions(template) VALUES($1)", [
    JSON.stringify([fileField(maxMb)]),
  ]);
  const app = await getApp();
  const created = await app.inject({
    method: "POST",
    url: "/api/me/projects",
    headers: asUser(userId),
    payload: { name: "Limits" },
  });
  expect(created.statusCode, created.body).toBe(200);
  return `/api/me/projects/${created.json().id}/uploads?fieldKey=doc`;
}

async function uploadPdf(url: string, size: number) {
  const app = await getApp();
  const boundary = `----hackos-${crypto.randomUUID()}`;
  const header = Buffer.from("%PDF-1.7\n");
  const response = await app.inject({
    method: "POST",
    url,
    headers: {
      ...asUser(userId),
      "content-type": `multipart/form-data; boundary=${boundary}`,
      "idempotency-key": crypto.randomUUID(),
    },
    payload: Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="doc.pdf"\r\nContent-Type: application/pdf\r\n\r\n`,
      ),
      header,
      Buffer.alloc(size - header.length),
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]),
  });
  const key = response.json().key ?? response.json().objectKey;
  if (key) stored.push(key);
  return response;
}

describe.each([
  ["application", applicationUrl],
  ["project", projectUrl],
])("%s file field", (_name, urlFor) => {
  it("accepts a file exactly at the field's own limit and refuses one byte more", async () => {
    const url = await urlFor(2);
    const fits = await uploadPdf(url, 2 * MB);
    expect(fits.statusCode, fits.body).toBe(200);
    const over = await uploadPdf(url, 2 * MB + 1);
    expect(over.statusCode, over.body).toBe(413);
    expect(over.json().error).toMatchObject({
      code: "payload_too_large",
      details: { code: ERROR_REASONS.FILE_TOO_LARGE, maxMb: 2 },
    });
  });

  it("names the field's own limit for a file over the upload maximum too", async () => {
    const over = await uploadPdf(await urlFor(2), 6 * MB);
    expect(over.statusCode, over.body).toBe(413);
    expect(over.json().error.details.maxMb).toBe(2);
  });

  it.each([[undefined], [20]])("names the 5 MB maximum when the field says %s", async (maxMb) => {
    const over = await uploadPdf(await urlFor(maxMb), 6 * MB);
    expect(over.statusCode, over.body).toBe(413);
    expect(over.json().error.details.maxMb).toBe(5);
  });

  it("accepts exactly 5 MB on a field whose stored limit is above it", async () => {
    const fits = await uploadPdf(await urlFor(20), 5 * MB);
    expect(fits.statusCode, fits.body).toBe(200);
  });

  it("answers a request that is not multipart as a client error", async () => {
    const app = await getApp();
    const response = await app.inject({
      method: "POST",
      url: await urlFor(),
      headers: { ...asUser(userId), "idempotency-key": crypto.randomUUID() },
      payload: { file: "nope" },
    });
    expect(response.statusCode, response.body).toBe(406);
    expect(response.json().error.code).toBe("bad_request");
  });
});
