import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import {
  createApplication,
  createResponse,
  expireConfirmationWindow,
  getResponse,
  latestConfirmationToken,
} from "./fixtures.js";

// H12/H15: an auto-accept return keeps the role while the response is `accepted` again.

const getApp = useTestApp();
let decider: number;
let keyCounter = 0;

beforeEach(async () => {
  decider = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_DECIDE]);
});

const applicationRoles = (userId: number) =>
  pool
    .query(`SELECT 1 FROM user_roles WHERE user_id = $1 AND source = 'application_confirmed'`, [
      userId,
    ])
    .then((r) => r.rows.length);

async function post(userId: number, url: string, payload?: object, key = false) {
  const a = await getApp();
  return a.inject({
    method: "POST",
    url,
    headers: {
      ...asUser(userId),
      ...(key ? { "idempotency-key": `auto-accept-role-loss-${++keyCounter}` } : {}),
    },
    ...(payload ? { payload } : {}),
  });
}

async function returnedWithAutoAccept(appId: number) {
  const a = await getApp();
  const userId = await createUser({ emailVerified: true });
  await a.inject({
    method: "PUT",
    url: `/api/applications/${appId}/response`,
    headers: asUser(userId),
    payload: { responses: { motivation: "yes" } },
  });
  const submit = () =>
    post(userId, `/api/applications/${appId}/response/submit`, {
      food_intolerances: [],
      shirt_size: "M",
    });
  await submit();
  const { rows } = await pool.query(
    `SELECT id FROM application_responses WHERE user_id = $1 AND application_id = $2`,
    [userId, appId],
  );
  const responseId = rows[0].id as number;
  await post(decider, `/api/responses/${responseId}/decide`, { decision: "accepted" });
  await post(decider, `/api/responses/${responseId}/send-decision`);
  await post(userId, "/api/applications/confirm", { token: await latestConfirmationToken(userId) });
  expect((await getResponse(responseId)).status).toBe("confirmed");
  const returned = await post(
    decider,
    `/api/responses/${responseId}/return-to-draft`,
    { allow_resubmit_after_close: true, auto_accept_on_resubmit: true },
    true,
  );
  expect(returned.statusCode).toBe(200);
  return { userId, responseId, submit };
}

async function acceptedWithRole(appId: number) {
  const { userId, responseId, submit } = await returnedWithAutoAccept(appId);
  expect((await submit()).statusCode).toBe(200);
  expect((await getResponse(responseId)).status).toBe("accepted");
  expect(await applicationRoles(userId)).toBeGreaterThan(0);
  return { userId, responseId };
}

it("does not accept a returned response once the form is full", async () => {
  const appId = await createApplication({ capacity: 1 });
  const { responseId, submit } = await returnedWithAutoAccept(appId);
  await createResponse(await createUser(), appId, { status: "accepted" });
  const res = await submit();
  expect(res.statusCode).toBe(409);
  expect(res.json().error.details.code).toBe("capacity_full");
  expect((await getResponse(responseId)).status).toBe("draft");
});

describe("an accepted response that still owns an application role", () => {
  it("loses the role when the applicant declines", async () => {
    const appId = await createApplication();
    const { userId, responseId } = await acceptedWithRole(appId);
    const res = await post(userId, `/api/me/responses/${responseId}/decline`);
    expect(res.statusCode).toBe(200);
    expect((await getResponse(responseId)).status).toBe("declined");
    expect(await applicationRoles(userId)).toBe(0);
  });

  it("loses the role when staff revoke the spot", async () => {
    const appId = await createApplication();
    const { userId, responseId } = await acceptedWithRole(appId);
    const res = await post(decider, `/api/responses/${responseId}/revoke-spot`);
    expect(res.statusCode).toBe(200);
    expect((await getResponse(responseId)).status).toBe("rejected");
    expect(await applicationRoles(userId)).toBe(0);
  });

  it("loses the role when the confirmation window expires", async () => {
    const { expireDueConfirmations } = await import("../../src/modules/applications/service.js");
    const appId = await createApplication({ confirmation_window_hours: 24 });
    const { userId, responseId } = await acceptedWithRole(appId);
    await expireConfirmationWindow(responseId);
    expect((await expireDueConfirmations()).expired).toBe(1);
    expect((await getResponse(responseId)).status).toBe("expired");
    expect(await applicationRoles(userId)).toBe(0);
  });

  it("loses the role, and the audit says so, when returned to draft without auto-accept", async () => {
    const appId = await createApplication();
    const { userId, responseId } = await acceptedWithRole(appId);
    const res = await post(
      decider,
      `/api/responses/${responseId}/return-to-draft`,
      { allow_resubmit_after_close: true, auto_accept_on_resubmit: false },
      true,
    );
    expect(res.statusCode).toBe(200);
    expect(await applicationRoles(userId)).toBe(0);
    const { rows } = await pool.query(
      `SELECT after FROM audit_log
        WHERE entity_type = 'application_response' AND entity_id = $1
          AND action = 'returned_to_draft' ORDER BY id DESC LIMIT 1`,
      [String(responseId)],
    );
    expect(rows[0].after.applicationRoleRevoked).toBe(true);
  });

  // H14: a decision staff take back no longer holds the place.
  it.each([
    "review",
    "rejected",
    "accepted",
  ] as const)("loses the role and ticket access when staff revert the decision to %s", async (decision) => {
    const appId = await createApplication();
    const { userId, responseId } = await acceptedWithRole(appId);
    const reverted = await post(decider, `/api/responses/${responseId}/revert-decision`, {
      decision,
    });
    expect(reverted.statusCode).toBe(200);
    expect(await applicationRoles(userId)).toBe(0);
    const access = await pool.query(`SELECT 1 FROM user_event_access WHERE user_id = $1`, [userId]);
    expect(access.rowCount).toBe(0);
  });

  it("does not leave the role behind when the reverted response ends up rejected", async () => {
    const appId = await createApplication();
    const { userId, responseId } = await acceptedWithRole(appId);
    await post(decider, `/api/responses/${responseId}/revert-decision`, { decision: "review" });
    await post(decider, `/api/responses/${responseId}/decide`, { decision: "rejected" });
    const sent = await post(decider, `/api/responses/${responseId}/send-decision`);
    expect(sent.statusCode).toBe(200);
    expect((await getResponse(responseId)).status).toBe("rejected");
    expect(await applicationRoles(userId)).toBe(0);
  });

  it("keeps the role when returned to draft with auto-accept again", async () => {
    const appId = await createApplication();
    const { userId, responseId } = await acceptedWithRole(appId);
    const res = await post(
      decider,
      `/api/responses/${responseId}/return-to-draft`,
      { allow_resubmit_after_close: true, auto_accept_on_resubmit: true },
      true,
    );
    expect(res.statusCode).toBe(200);
    expect(await applicationRoles(userId)).toBeGreaterThan(0);
  });
});
