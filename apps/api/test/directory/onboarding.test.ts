import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, useTestApp } from "../helpers.js";
import { admitParticipant } from "../projects/fixtures.js";

const getApp = useTestApp();

it("deferring a required step postpones onboarding completion (H53)", async () => {
  const app = await getApp();
  const user = await createUser();
  await admitParticipant(user);
  await pool.query("UPDATE users SET surname = 'Participant' WHERE id = $1", [user]);
  await pool.query(
    `INSERT INTO event_config (id, onboarding_config) VALUES (1, '{"dietary":{"required":true}}')
     ON CONFLICT (id) DO UPDATE SET onboarding_config = EXCLUDED.onboarding_config`,
  );

  const decide = (step: string, payload: object) =>
    app.inject({
      method: "PUT",
      url: `/api/me/onboarding/${step}`,
      headers: { ...asUser(user), "idempotency-key": crypto.randomUUID() },
      payload,
    });

  const deferred = await decide("dietary", {
    action: "defer",
    deferUntil: new Date(Date.now() + 3600_000).toISOString(),
  });
  expect(deferred.statusCode, deferred.body).toBe(200);
  expect(deferred.json().steps).toContainEqual(
    expect.objectContaining({ step: "dietary", required: true, status: "deferred" }),
  );

  const rejected = await decide("completion", { action: "complete" });
  expect(rejected.statusCode, rejected.body).toBe(400);
  expect(rejected.json().error.details.code).toBe(ERROR_REASONS.ONBOARDING_STEP_REQUIRED);

  await pool.query("UPDATE users SET dietary_confirmed_at = now() WHERE id = $1", [user]);
  expect((await decide("dietary", { action: "complete" })).statusCode).toBe(200);
  const completed = await decide("completion", { action: "complete" });
  expect(completed.statusCode, completed.body).toBe(200);
  expect(completed.json().steps).toContainEqual(
    expect.objectContaining({ step: "completion", status: "completed" }),
  );
});
