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

it("rejects malformed, required-skip, unfinished-fact and inapplicable decisions without recording them (H53)", async () => {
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
  const future = new Date(Date.now() + 3600_000).toISOString();

  expect((await decide("welcome", { action: "defer" })).statusCode).toBe(400);
  expect((await decide("welcome", { action: "skip", deferUntil: future })).statusCode).toBe(400);
  const past = new Date(Date.now() - 3600_000).toISOString();
  expect((await decide("welcome", { action: "defer", deferUntil: past })).statusCode).toBe(400);
  expect((await decide("mentor_profile", { action: "skip" })).statusCode).toBe(404);

  for (const action of ["skip", "decline"]) {
    const required = await decide("dietary", { action });
    expect(required.statusCode, required.body).toBe(400);
    expect(required.json().error.details.code).toBe(ERROR_REASONS.ONBOARDING_STEP_REQUIRED);
  }
  const unfinished = await decide("dietary", { action: "complete" });
  expect(unfinished.statusCode, unfinished.body).toBe(400);
  expect(unfinished.json().error.details.code).toBe(ERROR_REASONS.ONBOARDING_FACT_INCOMPLETE);

  const { rows } = await pool.query("SELECT 1 FROM onboarding_step_states WHERE user_id = $1", [
    user,
  ]);
  expect(rows).toHaveLength(0);

  expect((await decide("welcome", { action: "decline" })).statusCode).toBe(200);
  const { rows: decided } = await pool.query(
    "SELECT status FROM onboarding_step_states WHERE user_id = $1 AND step = 'welcome'",
    [user],
  );
  expect(decided[0].status).toBe("declined");
  expect((await decide("welcome", { action: "skip" })).statusCode).toBe(409);
  // Changing their mind is not a repeated decision, but only doing the step undoes turning it down.
  expect((await decide("welcome", { action: "complete" })).statusCode).toBe(200);
  expect((await decide("welcome", { action: "complete" })).statusCode).toBe(409);
});
