import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { databaseBefore } from "./migration-database.js";

/** H55, #1420: the New Year template with the first drawing gives way to the one with the scene. */
let database: Awaited<ReturnType<typeof databaseBefore>>;

beforeEach(async () => {
  database = await databaseBefore("new_year_scene", "1076_new_year_scene.sql");
}, 60_000);
afterEach(() => database?.client.end());

describe("letting go of the first New Year template", () => {
  it("archives it and leaves alone the campaigns and the other templates", async () => {
    const { client, migrate } = database;
    await client.query(
      `INSERT INTO campaigns (name, is_template, starter)
       VALUES ('First', true, 'new_year'), ('Own template', true, NULL), ('Made from it', false, NULL)`,
    );
    await migrate();
    const { rows } = await client.query("SELECT name, status, starter FROM campaigns ORDER BY id");
    expect(rows).toEqual([
      { name: "First", status: "archived", starter: null },
      { name: "Own template", status: "active", starter: null },
      { name: "Made from it", status: "active", starter: null },
    ]);
  });
});
