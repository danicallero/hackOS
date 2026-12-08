import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { createApplication, createResponse, getResponse } from "./fixtures.js";

/** H14/H15, plan/07 §2: a retried decision mutation replays the first result. */

const getApp = useTestApp();

async function setup(status: string) {
  const decider = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_DECIDE]);
  const applicant = await createUser({ emailVerified: true });
  const applicationId = await createApplication();
  const responseId = await createResponse(applicant, applicationId, { status });
  return { decider, responseId };
}

async function twice(
  decider: number,
  url: string,
  payload: Record<string, unknown> | undefined,
  method: "POST" | "PATCH" = "POST",
) {
  const app = await getApp();
  const headers = { ...asUser(decider), "idempotency-key": crypto.randomUUID() };
  const first = await app.inject({ method, url, headers, payload });
  const second = await app.inject({ method, url, headers, payload });
  return { first, second };
}

describe("decision mutations are idempotent", () => {
  it("replays a repeated decide with the same key", async () => {
    const { decider, responseId } = await setup("review");
    const { first, second } = await twice(decider, `/api/responses/${responseId}/decide`, {
      decision: "accepted",
    });
    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
    expect(second.json()).toEqual(first.json());
    expect(second.headers["idempotency-replayed"]).toBe("true");
  });

  it("sends a decision once and replays the retry instead of failing", async () => {
    const { decider, responseId } = await setup("accepted_internal");
    const { first, second } = await twice(
      decider,
      `/api/responses/${responseId}/send-decision`,
      undefined,
    );
    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
    expect((await getResponse(responseId)).status).toBe("accepted");
    const { rows } = await pool.query(
      `SELECT count(*)::int AS n FROM audit_log WHERE entity_id = $1 AND action = 'decision_sent'`,
      [String(responseId)],
    );
    expect(rows[0].n).toBe(1);
  });

  it("replays a repeated revert-decision", async () => {
    const { decider, responseId } = await setup("accepted_internal");
    const { first, second } = await twice(decider, `/api/responses/${responseId}/revert-decision`, {
      decision: "review",
    });
    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
  });

  it("replays a repeated batch decide", async () => {
    const { decider, responseId } = await setup("review");
    const { first, second } = await twice(decider, "/api/responses/batch/decide", {
      response_ids: [responseId],
      decision: "rejected",
    });
    expect(first.statusCode).toBe(200);
    expect(second.json()).toEqual(first.json());
  });
});

describe("revert-decision capacity (H14)", () => {
  it("refuses to flip a rejection to accepted when the form is full, then allows it once a place frees", async () => {
    const app = await getApp();
    const decider = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_DECIDE]);
    const applicationId = await createApplication({ capacity: 1 });
    const holder = await createUser({ emailVerified: true });
    const rejected = await createUser({ emailVerified: true });
    const holderResponse = await createResponse(holder, applicationId, {
      status: "accepted_internal",
    });
    const rejectedResponse = await createResponse(rejected, applicationId, {
      status: "rejected_internal",
    });
    const revert = () =>
      app.inject({
        method: "POST",
        url: `/api/responses/${rejectedResponse}/revert-decision`,
        headers: asUser(decider),
        payload: { decision: "accepted" },
      });

    const full = await revert();
    expect(full.statusCode).toBe(409);
    expect((await getResponse(rejectedResponse)).status).toBe("rejected_internal");

    await pool.query(`UPDATE application_responses SET status = 'review' WHERE id = $1`, [
      holderResponse,
    ]);
    expect((await revert()).statusCode).toBe(200);
    expect((await getResponse(rejectedResponse)).status).toBe("accepted_internal");
  });
});
