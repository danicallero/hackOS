import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

/** H44: logo upload through the API, owner-limited and idempotent. */

const getApp = useTestApp();

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

async function upload(
  userId: number,
  enterpriseId: number,
  opts: {
    variant?: string;
    contentType?: string;
    key?: string;
    omitFile?: boolean;
    bytes?: Buffer;
  } = {},
) {
  const a = await getApp();
  const boundary = `----hackos-${crypto.randomUUID()}`;
  const file = opts.omitFile
    ? Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="note"\r\n\r\nx\r\n`)
    : Buffer.concat([
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="logo"\r\nContent-Type: ${opts.contentType ?? "image/png"}\r\n\r\n`,
        ),
        opts.bytes ?? PNG,
        Buffer.from("\r\n"),
      ]);
  return a.inject({
    method: "POST",
    url: `/api/enterprises/${enterpriseId}/logo${opts.variant ? `?variant=${opts.variant}` : ""}`,
    headers: {
      ...asUser(userId),
      "content-type": `multipart/form-data; boundary=${boundary}`,
      "idempotency-key": opts.key ?? crypto.randomUUID(),
    },
    payload: Buffer.concat([file, Buffer.from(`--${boundary}--\r\n`)]),
  });
}

async function enterprise(name: string): Promise<number> {
  const { rows } = await pool.query(`INSERT INTO enterprises (name) VALUES ($1) RETURNING id`, [
    name,
  ]);
  return rows[0].id;
}

describe("enterprise logo upload (H44)", () => {
  it("stores the logo per variant and audits it", async () => {
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const id = await enterprise("Logo Co");
    const standard = await upload(admin, id);
    expect(standard.statusCode, standard.body).toBe(200);
    const negative = await upload(admin, id, { variant: "negative" });
    expect(negative.json().variant).toBe("negative");
    const { rows } = await pool.query(
      "SELECT logo_url, logo_negative_url FROM enterprises WHERE id = $1",
      [id],
    );
    expect(rows[0].logo_url).toBe(standard.json().logoUrl);
    expect(rows[0].logo_negative_url).toBe(negative.json().logoUrl);
    expect(rows[0].logo_url).not.toBe(rows[0].logo_negative_url);
    const actions = await pool.query(
      "SELECT action FROM audit_log WHERE entity_type = 'enterprise' AND entity_id = $1 ORDER BY id",
      [id],
    );
    expect(actions.rows.map((r) => r.action)).toEqual(["logo_updated", "negative_logo_updated"]);
  });

  it("rejects unsupported types, missing files and unlinked users", async () => {
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const id = await enterprise("Rejects Co");
    const html = await upload(admin, id, { contentType: "text/html" });
    expect(html.statusCode).toBe(400);
    expect((await upload(admin, id, { omitFile: true })).statusCode).toBe(400);
    expect((await upload(await createUser(), id)).statusCode).toBe(403);
    const { rows } = await pool.query("SELECT logo_url FROM enterprises WHERE id = $1", [id]);
    expect(rows[0].logo_url).toBeNull();
  });

  it("refuses a logo over 5 MB with the limit", async () => {
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const id = await enterprise("Heavy Co");
    const res = await upload(admin, id, { bytes: Buffer.alloc(5 * 1024 * 1024 + 1) });
    expect(res.statusCode, res.body).toBe(413);
    expect(res.json().error.details).toEqual({ code: ERROR_REASONS.FILE_TOO_LARGE, maxMb: 5 });
    const { rows } = await pool.query("SELECT logo_url FROM enterprises WHERE id = $1", [id]);
    expect(rows[0].logo_url).toBeNull();
  });

  it("replays a repeated idempotency key without a second audit row", async () => {
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const id = await enterprise("Replay Co");
    const key = crypto.randomUUID();
    const first = await upload(admin, id, { key });
    const second = await upload(admin, id, { key });
    expect(second.json().logoUrl).toBe(first.json().logoUrl);
    const audits = await pool.query(
      "SELECT 1 FROM audit_log WHERE entity_type = 'enterprise' AND entity_id = $1",
      [id],
    );
    expect(audits.rowCount).toBe(1);
  });
});
