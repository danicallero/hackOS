import "../campaigns/env.js";
import { type AuditFacts, auditChanges } from "@hackos/shared/audit-about";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { auditRows } from "../campaigns/fixtures.js";
import { closeOld, scoped, setup } from "../edition-fixtures.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

const getApp = useTestApp();
type Headers = Record<string, string>;

const manager = async () => asUser(await createUserWithCapabilities([CAPABILITIES.BRAND_MANAGE]));
const PATH = "/api/brand/colors";

async function change(headers: Headers, payload: object, key?: string) {
  const app = await getApp();
  return app.inject({
    ...{ method: "PATCH" as const, url: PATH, payload },
    headers: { ...headers, ...(key && { "idempotency-key": key }) },
  });
}
const read = async (headers: Headers) =>
  (await getApp()).inject({ method: "GET", url: PATH, headers });

describe("an edition's brand colors (#2138, H53)", () => {
  it("changes only the ones it is told, and goes back to the one hackOS has", async () => {
    const headers = await manager();
    expect((await read(headers)).json()).toEqual({});
    expect((await change(headers, { accent: "#5b2a86" })).json()).toEqual({ accent: "#5b2a86" });
    const both = { accent: "#5b2a86", sky: "#bfe3d0" };
    expect((await change(headers, { sky: "#bfe3d0" })).json()).toEqual(both);
    expect((await change(headers, { accent: null })).json()).toEqual({ sky: "#bfe3d0" });
    expect((await read(headers)).json()).toEqual({ sky: "#bfe3d0" });
    const rows = await auditRows("colors", "brand_colors");
    expect(rows).toHaveLength(3);
    expect(rows[2]).toMatchObject({ action: "updated", before: both, after: { sky: "#bfe3d0" } });
    const shown = rows.map((row) =>
      auditChanges(row as unknown as AuditFacts).map(({ field, before, after }) => ({
        ...{ field, before, after },
      })),
    );
    expect(shown).toEqual([
      [{ field: "accent", before: undefined, after: "#5b2a86" }],
      [{ field: "sky", before: undefined, after: "#bfe3d0" }],
      [{ field: "accent", before: "#5b2a86", after: null }],
    ]);
  });

  it("writes nothing when nothing changes, or when the same request comes again", async () => {
    const headers = await manager();
    await change(headers, { accent: "#5b2a86" }, "same");
    await change(headers, { accent: "#5b2a86" }, "same");
    await change(headers, { accent: "#5b2a86", dark: null });
    expect(await auditRows("colors", "brand_colors")).toHaveLength(1);
  });

  it("refuses colors that leave a text hard to read, also with the ones already chosen", async () => {
    const headers = await manager();
    await change(headers, { light: "#e4e4e4" });
    const res = await change(headers, { accent: "#d03010" });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.details).toEqual({
      code: "brand_colors_unreadable",
      pairs: [
        ["light", "accent"],
        ["accent", "sky"],
      ],
    });
    expect((await read(headers)).json()).toEqual({ light: "#e4e4e4" });
  });

  it("refuses a dark color that is lighter than what is drawn under it", async () => {
    const headers = await manager();
    const res = await change(headers, {
      ...{ dark: "#ffffff", light: "#101010", sky: "#1f3a5f" },
      ...{ accent: "#ff9a80", highlight: "#6b4400" },
    });
    expect([res.statusCode, res.json().error.details]).toEqual([
      ...[400, { code: "brand_dark_too_light", colors: ["light", "sky", "highlight"] }],
    ]);
    expect((await read(headers)).json()).toEqual({});
  });

  it("checks two changes at once one after the other", async () => {
    const headers = await manager();
    const answers = await Promise.all([
      change(headers, { light: "#e4e4e4" }),
      change(headers, { accent: "#d03010" }),
    ]);
    expect(answers.map(({ statusCode }) => statusCode).sort()).toEqual([200, 400]);
  });

  it("refuses what is not a color", async () => {
    const headers = await manager();
    for (const body of [{ accent: "red" }, { navy: "#000000" }]) {
      expect((await change(headers, body)).statusCode).toBe(400);
    }
  });

  it("needs its own permission", async () => {
    const headers = asUser(await createUserWithCapabilities([CAPABILITIES.EVENT_MANAGE]));
    expect((await read(headers)).statusCode).toBe(403);
    expect((await change(headers, { sky: null })).statusCode).toBe(403);
  });

  it("keeps each edition's apart, and a closed one as it was", async () => {
    await setup();
    const id = await createUserWithCapabilities([CAPABILITIES.BRAND_MANAGE]);
    await pool.query("UPDATE user_roles SET event_key = 'old' WHERE user_id = $1", [id]);
    const old = scoped(id, "old");
    await change(old, { accent: "#5b2a86" });
    await closeOld();
    const res = await change(old, { accent: null });
    expect([res.statusCode, res.json().error.code]).toEqual([409, "edition_closed"]);
    expect((await read(old)).json()).toEqual({ accent: "#5b2a86" });
    expect((await read(await manager())).json()).toEqual({});
  });
});
