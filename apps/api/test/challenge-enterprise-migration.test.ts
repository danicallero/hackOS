import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { databaseUrl, resetScratchDatabase } from "./test-database.js";
import { TEST_DATABASE_URL } from "./test-env.js";

/** H43, H44: a challenge points at its company, and the previous release keeps working. */
const databaseName = `${decodeURIComponent(new URL(TEST_DATABASE_URL).pathname.slice(1))}_challenge_enterprise`;
const directory = join(dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations");
const target = "1043_challenge_enterprise.sql";

let client: pg.Client;

async function insert(sql: string, params: unknown[] = []): Promise<number> {
  return (await client.query<{ id: number }>(`${sql} RETURNING id`, params)).rows[0]!.id;
}

const company = (name: string) => insert("INSERT INTO enterprises (name) VALUES ($1)", [name]);
const person = (email: string) =>
  insert("INSERT INTO users (email, email_verified) VALUES ($1, true)", [email]);
const sponsor = (enterpriseId: number, userId: number | null) =>
  insert("INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2)", [enterpriseId, userId]);
const challengeOfPreviousRelease = (author: number, title: string) =>
  insert("INSERT INTO challenges (author, title) VALUES ($1, $2)", [author, title]);

async function migrate(): Promise<void> {
  await client.query("BEGIN");
  await client.query(await readFile(join(directory, target), "utf8"));
  await client.query("COMMIT");
}

/** What each release reads, and whether `author` is a row with no person. */
async function owners() {
  const { rows } = await client.query(
    `SELECT c.title, c.enterprise_id, s.enterprise_id AS previous, s.user_id AS person,
            qg.enterprise_id AS queue
       FROM challenges c
       JOIN sponsors s ON s.id = c.author
       JOIN queue_group_challenges qgc ON qgc.challenge_id = c.id
       JOIN queue_groups qg ON qg.id = qgc.queue_group_id
      ORDER BY c.id`,
  );
  return rows;
}

const owned = (title: string, enterpriseId: number) => ({
  title,
  enterprise_id: enterpriseId,
  previous: enterpriseId,
  person: null,
  queue: enterpriseId,
});

beforeEach(async () => {
  await resetScratchDatabase(databaseName);
  client = new pg.Client({ connectionString: databaseUrl(databaseName) });
  await client.connect();
  const files = (await readdir(directory)).filter((name) => name < target).sort();
  for (const name of files) await client.query(await readFile(join(directory, name), "utf8"));
});

afterEach(async () => {
  await client.end();
});

describe("1043 challenge enterprise (H43, H44)", () => {
  it("takes the company of every challenge, closed editions included, without touching updated_at", async () => {
    const acme = await company("Acme");
    const beta = await company("Beta");
    const rep = await sponsor(acme, await person("rep@acme.test"));
    await challengeOfPreviousRelease(rep, "By a person");
    await challengeOfPreviousRelease(await sponsor(beta, null), "By nobody");
    await client.query("UPDATE editions SET status = 'closed', closed_at = now()");
    const updated = "SELECT id, updated_at FROM challenges ORDER BY id";
    const { rows: before } = await client.query(updated);

    await migrate();

    expect(await owners()).toEqual([owned("By a person", acme), owned("By nobody", beta)]);
    expect((await client.query(updated)).rows).toEqual(before);
    const { rows: people } = await client.query(
      "SELECT enterprise_id, count(user_id)::int AS people, count(*)::int AS total FROM sponsors GROUP BY 1 ORDER BY 1",
    );
    expect(people).toEqual([
      { enterprise_id: acme, people: 1, total: 2 },
      { enterprise_id: beta, people: 0, total: 1 },
    ]);
  });

  it("keeps both columns right whichever release inserts", async () => {
    await migrate();
    const acme = await company("Acme");
    const rep = await sponsor(acme, await person("rep@acme.test"));

    await challengeOfPreviousRelease(rep, "Previous");
    await insert("INSERT INTO challenges (enterprise_id, title) VALUES ($1, 'New')", [acme]);
    expect(await owners()).toEqual([owned("Previous", acme), owned("New", acme)]);

    // Neither release has to look at challenges to remove a person.
    await client.query("DELETE FROM sponsors WHERE id = $1", [rep]);
    expect((await client.query("SELECT 1 FROM sponsors")).rowCount).toBe(1);

    await expect(
      insert("INSERT INTO challenges (title) VALUES ('Of no company')"),
    ).rejects.toMatchObject({ code: "23502" });
  });

  it("tells the previous release which row of a review fixture to delete", async () => {
    await migrate();
    const fixture = await company("Review fixture");
    const challenge = await insert(
      "INSERT INTO challenges (enterprise_id, title, is_test_account) VALUES ($1, 'Fixture', true)",
      [fixture],
    );
    await client.query(
      "INSERT INTO review_fixture_accounts (fixture_key) VALUES ('participant-explorer') ON CONFLICT DO NOTHING",
    );
    await client.query(
      `INSERT INTO review_fixture_queues (fixture_key, enterprise_id, challenge_id, generation)
       VALUES ('participant-explorer', $1, $2, 1)`,
      [fixture, challenge],
    );
    const { rows } = await client.query(
      `SELECT f.sponsor_id = c.author AS same FROM review_fixture_queues f
         JOIN challenges c ON c.id = f.challenge_id`,
    );
    expect(rows).toEqual([{ same: true }]);
  });
});
