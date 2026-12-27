import { expect, it } from "vitest";
import { pool } from "../src/db/pool.js";
import { useTestApp } from "./helpers.js";

useTestApp();

const scheduleEnd = async () =>
  (await pool.query(`SELECT schedule_end_at FROM queue_settings WHERE id = 1`)).rows[0]
    .schedule_end_at;

// A schedule left closed stopped the automatic calls of whichever file ran next.
it("does not carry a closed judging schedule into the next test", async () => {
  await pool.query(`UPDATE queue_settings SET schedule_end_at = now() - interval '1 hour'`);
  expect(await scheduleEnd()).not.toBeNull();
});

it("starts from the default queue settings", async () => {
  expect(await scheduleEnd()).toBeNull();
});
