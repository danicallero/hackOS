import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { pool } from "../../src/db/pool.js";
import {
  asUser,
  createRole,
  createUser,
  createUserWithCapabilities,
  useTestApp,
} from "../helpers.js";
import {
  createApplication,
  createResponse,
  expireConfirmationWindow,
  getResponse,
  getUserSensitive,
  latestConfirmationToken,
} from "./fixtures.js";

/** H13/H14/H15: review -> decide -> send -> confirm/decline/expire, with all the guards. */

const getApp = useTestApp();
let reviewer: number;
let manager: number;
let decider: number;
let confirmOverride: number;

beforeEach(async () => {
  reviewer = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_REVIEW]);
  manager = await createUserWithCapabilities([
    CAPABILITIES.APPLICATIONS_REVIEW,
    CAPABILITIES.APPLICATIONS_MANAGE,
  ]);
  decider = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_DECIDE]);
  confirmOverride = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_CONFIRM_OVERRIDE]);
});

/** Create a verified applicant with a SUBMITTED response, intolerances set. */
async function submittedApplicant(appId: number): Promise<{ userId: number; responseId: number }> {
  const a = await getApp();
  const userId = await createUser({ emailVerified: true });
  await a.inject({
    method: "PUT",
    url: `/api/applications/${appId}/response`,
    headers: asUser(userId),
    payload: { responses: { motivation: "yes" } },
  });
  await a.inject({
    method: "POST",
    url: `/api/applications/${appId}/response/submit`,
    headers: asUser(userId),
    payload: { food_intolerances: [7], food_intolerance_notes: "veg", shirt_size: "M" },
  });
  const { rows } = await pool.query(
    `SELECT id FROM application_responses WHERE user_id = $1 AND application_id = $2`,
    [userId, appId],
  );
  return { userId, responseId: rows[0].id };
}

async function toAcceptedSent(appId: number): Promise<{ userId: number; responseId: number }> {
  const a = await getApp();
  const { userId, responseId } = await submittedApplicant(appId);
  await a.inject({
    method: "POST",
    url: `/api/responses/${responseId}/decide`,
    headers: asUser(decider),
    payload: { decision: "accepted" },
  });
  await a.inject({
    method: "POST",
    url: `/api/responses/${responseId}/send-decision`,
    headers: asUser(decider),
  });
  return { userId, responseId };
}

describe("read-only decision access (H57)", () => {
  it("shows internal and sent decisions while denying all decision mutations without side effects", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const internalId = await createResponse(await createUser(), appId, {
      status: "accepted_internal",
    });
    const sentId = await createResponse(await createUser(), appId, {
      status: "accepted",
      decision_sent_at: new Date().toISOString(),
    });
    const headers = asUser(reviewer);
    const poolRead = await a.inject({
      method: "GET",
      url: `/api/applications/${appId}/decision-pool`,
      headers,
    });
    expect(poolRead.statusCode).toBe(200);
    expect(poolRead.json().accepted.unsent.map((row: { id: number }) => row.id)).toEqual([
      internalId,
    ]);
    expect(poolRead.json().accepted.sent.map((row: { id: number }) => row.id)).toEqual([sentId]);
    for (const [status, id] of [
      ["accepted_internal", internalId],
      ["accepted", sentId],
    ] as const) {
      const list = await a.inject({
        method: "GET",
        url: `/api/applications/${appId}/responses?status=${status}`,
        headers,
      });
      expect(list.statusCode).toBe(200);
      expect(list.json().responses.map((row: { id: number }) => row.id)).toEqual([id]);
    }
    const before = await pool.query("SELECT * FROM application_responses ORDER BY id");
    const effects = async () =>
      (
        await pool.query(`SELECT
      (SELECT count(*) FROM audit_log) AS audits,
      (SELECT count(*) FROM notification_outbox) AS notifications,
      (SELECT count(*) FROM email_verification_tokens) AS tokens`)
      ).rows;
    const beforeEffects = await effects();
    const actions = [
      "decide",
      "send-decision",
      "resend-decision",
      "revert-decision",
      "re-accept",
      "revoke-spot",
    ];
    for (const action of actions) {
      const payload =
        action === "decide"
          ? { decision: "accepted" }
          : action === "revert-decision"
            ? { decision: "review" }
            : {};
      const single = await a.inject({
        method: "POST",
        url: `/api/responses/${sentId}/${action}`,
        headers,
        payload,
      });
      expect(single.statusCode, action).toBe(403);
      const batch = await a.inject({
        method: "POST",
        url: `/api/responses/batch/${action}`,
        headers,
        payload: { ...payload, response_ids: [internalId, sentId] },
      });
      expect(batch.statusCode, `batch ${action}`).toBe(403);
    }
    for (const action of ["confirm", "decline"]) {
      const result = await a.inject({
        method: "POST",
        url: `/api/responses/${sentId}/${action}`,
        headers,
        payload: {},
      });
      expect(result.statusCode, action).toBe(403);
    }
    const sendAll = await a.inject({
      method: "POST",
      url: `/api/applications/${appId}/send-decisions`,
      headers,
      payload: {},
    });
    expect(sendAll.statusCode).toBe(403);
    expect((await pool.query("SELECT * FROM application_responses ORDER BY id")).rows).toEqual(
      before.rows,
    );
    expect(await effects()).toEqual(beforeEffects);
  });
});

describe("review + decide (H13, H14)", () => {
  it("lets reviewers review and decision-makers read the pool, but only decision-makers publish", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { responseId } = await submittedApplicant(appId);

    const reviewerList = await a.inject({
      method: "GET",
      url: `/api/applications/${appId}/responses`,
      headers: asUser(reviewer),
    });
    const deciderList = await a.inject({
      method: "GET",
      url: `/api/applications/${appId}/responses`,
      headers: asUser(decider),
    });
    expect(reviewerList.statusCode).toBe(200);
    expect(deciderList.statusCode).toBe(200);

    const forbidden = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/decide`,
      headers: asUser(reviewer),
      payload: { decision: "accepted" },
    });
    expect(forbidden.statusCode).toBe(403);
  });

  it("returns a response to a closed-form draft and can auto-accept its resubmission", async () => {
    const a = await getApp();
    const appId = await createApplication({
      close_at: new Date(Date.now() + 60_000).toISOString(),
    });
    const { userId, responseId } = await submittedApplicant(appId);
    await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/decide`,
      headers: asUser(decider),
      payload: { decision: "rejected" },
    });
    const returned = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/return-to-draft`,
      headers: { ...asUser(decider), "idempotency-key": "return-to-draft-1" },
      payload: { allow_resubmit_after_close: true, auto_accept_on_resubmit: true },
    });
    expect(returned.statusCode).toBe(200);
    expect((await getResponse(responseId)).status).toBe("draft");
    await pool.query(
      `UPDATE applications SET close_at = now() - interval '1 minute' WHERE id = $1`,
      [appId],
    );

    // A returned draft remains discoverable to its owner after the form closes.
    expect(
      (
        await a.inject({
          method: "GET",
          url: `/api/public/applications/${appId}`,
          headers: asUser(userId),
        })
      ).statusCode,
    ).toBe(200);
    const resubmitted = await a.inject({
      method: "POST",
      url: `/api/applications/${appId}/response/submit`,
      headers: asUser(userId),
      payload: { food_intolerances: [], shirt_size: "M" },
    });
    expect(resubmitted.statusCode).toBe(200);
    expect((await getResponse(responseId)).status).toBe("accepted");
    expect((await getResponse(responseId)).confirmation_token_id).not.toBeNull();
  });

  it("returns a confirmed applicant to draft: auto-accept keeps their role, plain draft revokes it", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { userId, responseId } = await toAcceptedSent(appId);
    const firstToken = await latestConfirmationToken(userId);
    expect(
      (
        await a.inject({
          method: "POST",
          url: "/api/applications/confirm",
          headers: asUser(userId),
          payload: { token: firstToken },
        })
      ).statusCode,
    ).toBe(200);
    const kept = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/return-to-draft`,
      headers: { ...asUser(decider), "idempotency-key": "confirmed-draft-auto-1" },
      payload: { allow_resubmit_after_close: true, auto_accept_on_resubmit: true },
    });
    expect(kept.statusCode).toBe(200);
    expect(
      (
        await pool.query(
          `SELECT 1 FROM user_roles WHERE user_id = $1 AND source = 'application_confirmed'`,
          [userId],
        )
      ).rows.length,
    ).toBeGreaterThan(0);
    await a.inject({
      method: "POST",
      url: `/api/applications/${appId}/response/submit`,
      headers: asUser(userId),
      payload: { food_intolerances: [], shirt_size: "L" },
    });
    expect((await getResponse(responseId)).status).toBe("accepted");

    const secondToken = await latestConfirmationToken(userId);
    await a.inject({
      method: "POST",
      url: "/api/applications/confirm",
      headers: asUser(userId),
      payload: { token: secondToken },
    });
    const revoked = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/return-to-draft`,
      headers: { ...asUser(decider), "idempotency-key": "confirmed-draft-plain-1" },
      payload: { allow_resubmit_after_close: true, auto_accept_on_resubmit: false },
    });
    expect(revoked.statusCode).toBe(200);
    expect(
      (
        await pool.query(
          `SELECT 1 FROM user_roles WHERE user_id = $1 AND source = 'application_confirmed'`,
          [userId],
        )
      ).rows,
    ).toHaveLength(0);
  });

  it("per-reviewer rows are independent; staff notes are shared", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { responseId } = await submittedApplicant(appId);
    const reviewer2 = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_REVIEW]);

    await a.inject({
      method: "PUT",
      url: `/api/responses/${responseId}/my-review`,
      headers: asUser(reviewer),
      payload: { score: 4, notes: "strong" },
    });
    await a.inject({
      method: "PUT",
      url: `/api/responses/${responseId}/my-review`,
      headers: asUser(reviewer2),
      payload: { score: 2 },
    });
    const { rows } = await pool.query(
      `SELECT count(*)::int AS n, avg(score)::float AS avg FROM applicant_reviews WHERE response_id = $1`,
      [responseId],
    );
    expect(rows[0].n).toBe(2);
    expect(rows[0].avg).toBe(3);

    await a.inject({
      method: "PATCH",
      url: `/api/responses/${responseId}/staff-notes`,
      headers: asUser(reviewer),
      payload: { staff_notes: "discuss" },
    });
    const r = await getResponse(responseId);
    expect(r.status).toBe("review");

    const clearedStaffNotes = await a.inject({
      method: "PATCH",
      url: `/api/responses/${responseId}/staff-notes`,
      headers: asUser(reviewer),
      payload: { staff_notes: null },
    });
    expect(clearedStaffNotes.statusCode).toBe(200);
    const { rows: clearedNoteRows } = await pool.query(
      `SELECT notes FROM users WHERE id = (SELECT user_id FROM application_responses WHERE id = $1)`,
      [responseId],
    );
    expect(clearedNoteRows[0].notes).toBeNull();

    const clearedReview = await a.inject({
      method: "PUT",
      url: `/api/responses/${responseId}/my-review`,
      headers: asUser(reviewer),
      payload: { score: 4, notes: null },
    });
    expect(clearedReview.statusCode).toBe(200);

    // H13: a reviewer gets the aggregate plus their own row; manager-only
    // reveal returns every reviewer's row (author_name included).
    const detail = await a.inject({
      method: "GET",
      url: `/api/responses/${responseId}`,
      headers: asUser(reviewer),
    });
    expect(detail.statusCode).toBe(200);
    const body = detail.json();
    expect(body.review_count).toBe(2);
    expect(body.avg_score).toBe(3);
    expect(body.reviews).toHaveLength(1);
    expect(body.reviews[0].author_id).toBe(reviewer);
    expect(body.reviews[0].notes).toBeNull();

    const managerDetail = await a.inject({
      method: "GET",
      url: `/api/responses/${responseId}`,
      headers: asUser(manager),
    });
    expect(managerDetail.statusCode).toBe(200);
    expect(managerDetail.json().reviews).toHaveLength(2);
    for (const review of managerDetail.json().reviews) {
      expect(typeof review.author_name).toBe("string");
    }

    // The list endpoint embeds the caller's own row, so the client can show
    // an "already reviewed by me" indicator without another call.
    const list = await a.inject({
      method: "GET",
      url: `/api/applications/${appId}/responses`,
      headers: asUser(reviewer),
    });
    const listed = list.json().responses.find((row: { id: number }) => row.id === responseId);
    expect(listed.reviews).toHaveLength(1);
    expect(
      listed.reviews.some((review: { author_id: number }) => review.author_id === reviewer),
    ).toBe(true);

    const managerList = await a.inject({
      method: "GET",
      url: `/api/applications/${appId}/responses`,
      headers: asUser(manager),
    });
    const managerListed = managerList
      .json()
      .responses.find((row: { id: number }) => row.id === responseId);
    expect(managerListed.reviews).toHaveLength(2);
  });

  it("rejects a score outside 0-5", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { responseId } = await submittedApplicant(appId);

    const tooHigh = await a.inject({
      method: "PUT",
      url: `/api/responses/${responseId}/my-review`,
      headers: asUser(reviewer),
      payload: { score: 6 },
    });
    expect(tooHigh.statusCode).toBe(400);

    const belowMin = await a.inject({
      method: "PUT",
      url: `/api/responses/${responseId}/my-review`,
      headers: asUser(reviewer),
      payload: { score: -1 },
    });
    expect(belowMin.statusCode).toBe(400);

    const atMax = await a.inject({
      method: "PUT",
      url: `/api/responses/${responseId}/my-review`,
      headers: asUser(reviewer),
      payload: { score: 5 },
    });
    expect(atMax.statusCode).toBe(200);
  });

  it("decision is internal until sent: applicant sees 'review' while decision_sent_at is null", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { userId, responseId } = await submittedApplicant(appId);
    await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/decide`,
      headers: asUser(decider),
      payload: { decision: "accepted" },
    });

    // internally accepted…
    expect((await getResponse(responseId)).status).toBe("accepted_internal");
    // …but the applicant status endpoint masks it as review
    const mine = await a.inject({
      method: "GET",
      url: `/api/applications/${appId}/response`,
      headers: asUser(userId),
    });
    expect(mine.json().status).toBe("review");

    // after sending, the applicant sees accepted
    await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/send-decision`,
      headers: asUser(decider),
    });
    const after = await a.inject({
      method: "GET",
      url: `/api/applications/${appId}/response`,
      headers: asUser(userId),
    });
    expect(after.json().status).toBe("accepted");
  });

  it("revert flips unsent decisions and sends decided responses back to review", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { responseId } = await submittedApplicant(appId);

    // accept internally
    await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/decide`,
      headers: asUser(decider),
      payload: { decision: "accepted" },
    });
    expect((await getResponse(responseId)).status).toBe("accepted_internal");

    // reject internally (revert)
    const revertToReject = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/revert-decision`,
      headers: asUser(decider),
      payload: { decision: "rejected" },
    });
    expect(revertToReject.statusCode).toBe(200);
    expect((await getResponse(responseId)).status).toBe("rejected_internal");

    // accept again (revert back)
    const revertToAccept = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/revert-decision`,
      headers: asUser(decider),
      payload: { decision: "accepted" },
    });
    expect(revertToAccept.statusCode).toBe(200);
    expect((await getResponse(responseId)).status).toBe("accepted_internal");

    // send the decision
    await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/send-decision`,
      headers: asUser(decider),
    });
    expect((await getResponse(responseId)).status).toBe("accepted");

    // sent decisions can go back to review for re-review; the confirmation
    // token is invalidated and decision timestamps are cleared.
    const afterSend = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/revert-decision`,
      headers: asUser(decider),
      payload: { decision: "review" },
    });
    expect(afterSend.statusCode).toBe(200);
    const reverted = await getResponse(responseId);
    expect(reverted.status).toBe("review");
    expect(reverted.decision_sent_at).toBeNull();
    expect(reverted.confirmation_token_id).toBeNull();
  });

  it("rejection reason: hidden from the applicant until sent, then in the email (H14)", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { userId, responseId } = await submittedApplicant(appId);

    const decide = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/decide`,
      headers: asUser(decider),
      payload: { decision: "rejected" },
    });
    expect(decide.statusCode).toBe(200);
    expect((await getResponse(responseId)).rejection_reason).toBeNull();

    const setReason = (reason: string | null) =>
      a.inject({
        method: "PATCH",
        url: `/api/responses/${responseId}/rejection-reason`,
        headers: asUser(decider),
        payload: { reason },
      });
    expect((await setReason("  First draft  ")).statusCode).toBe(200);
    expect((await setReason("  Incomplete answers  ")).statusCode).toBe(200);
    expect((await getResponse(responseId)).rejection_reason).toBe("Incomplete answers");
    const unauthorized = await a.inject({
      method: "PATCH",
      url: `/api/responses/${responseId}/rejection-reason`,
      headers: asUser(reviewer),
      payload: { reason: "nope" },
    });
    expect(unauthorized.statusCode).toBe(403);

    const mine = async () =>
      (
        await a.inject({
          method: "GET",
          url: `/api/applications/${appId}/response`,
          headers: asUser(userId),
        })
      ).json();
    const before = await mine();
    expect(before.status).toBe("review");
    expect(before.rejection_reason).toBeNull();

    await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/send-decision`,
      headers: asUser(decider),
    });
    const after = await mine();
    expect(after.status).toBe("rejected");
    expect(after.rejection_reason).toBe("Incomplete answers");

    const { rows } = await pool.query(
      `SELECT payload FROM notification_outbox WHERE user_id = $1`,
      [userId],
    );
    expect(rows[0].payload.vars.rejectionDetails).toContain("Incomplete answers");
    // Once sent, the reason can no longer be edited.
    expect((await setReason("late edit")).statusCode).toBe(409);

    // Going back to review drops the reason.
    await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/revert-decision`,
      headers: asUser(decider),
      payload: { decision: "review" },
    });
    expect((await getResponse(responseId)).rejection_reason).toBeNull();
  });

  it("rejection without a reason sends the plain rejection email (H14)", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { userId, responseId } = await submittedApplicant(appId);
    await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/decide`,
      headers: asUser(decider),
      payload: { decision: "rejected" },
    });
    await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/send-decision`,
      headers: asUser(decider),
    });
    const { rows } = await pool.query(
      `SELECT payload FROM notification_outbox WHERE user_id = $1`,
      [userId],
    );
    expect(rows[0].payload.vars.rejectionDetails).toBe("");
  });

  it("capacity guard: accepting past capacity is a 409", async () => {
    const a = await getApp();
    const appId = await createApplication({ capacity: 1 });
    const first = await submittedApplicant(appId);
    const second = await submittedApplicant(appId);
    const ok = await a.inject({
      method: "POST",
      url: `/api/responses/${first.responseId}/decide`,
      headers: asUser(decider),
      payload: { decision: "accepted" },
    });
    expect(ok.statusCode).toBe(200);
    const full = await a.inject({
      method: "POST",
      url: `/api/responses/${second.responseId}/decide`,
      headers: asUser(decider),
      payload: { decision: "accepted" },
    });
    expect(full.statusCode).toBe(409);
    expect(full.json().error.details.code).toBe("capacity_full");
  });

  it("batch send stamps decision_sent_at, issues a spot token + an application email", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { userId, responseId } = await submittedApplicant(appId);
    await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/decide`,
      headers: asUser(decider),
      payload: { decision: "accepted" },
    });
    const send = await a.inject({
      method: "POST",
      url: `/api/applications/${appId}/send-decisions`,
      headers: asUser(decider),
      payload: {},
    });
    expect(send.json().sent).toBe(1);

    const r = await getResponse(responseId);
    expect(r.decision_sent_at).not.toBeNull();
    expect(r.confirmation_token_id).not.toBeNull();

    const { rows: outbox } = await pool.query(
      `SELECT category, channel, payload FROM notification_outbox WHERE user_id = $1`,
      [userId],
    );
    expect(outbox).toHaveLength(1);
    expect(outbox[0].category).toBe("application");
    expect(outbox[0].payload.template).toBe("application.decision");
  });
});

async function spotAudits(responseId: number, action: string) {
  const { rows } = await pool.query(
    `SELECT actor_id, subject_user_id FROM audit_log
      WHERE entity_type = 'application_response' AND entity_id = $1 AND action = $2`,
    [String(responseId), action],
  );
  return rows;
}

describe("confirm / decline (H15)", () => {
  it("does not issue a ticket until a role-bearing acceptance is confirmed", async () => {
    // H8/H15: an accepted response only becomes event access once its
    // configured role is assigned on confirmation. The old mentor-only
    // early-ticket exception no longer exists.
    const mentorRoleId = await createRole([], { name: "Mentor" });
    const mentorAppId = await createApplication();
    await pool.query(
      `INSERT INTO application_grants_roles (application_id, role_id) VALUES ($1, $2)`,
      [mentorAppId, mentorRoleId],
    );
    const { userId } = await toAcceptedSent(mentorAppId);
    const { rows } = await pool.query(`SELECT token FROM tickets WHERE user_id = $1`, [userId]);
    expect(rows).toHaveLength(0);

    const token = await latestConfirmationToken(userId);
    const confirmation = await (await getApp()).inject({
      method: "POST",
      url: "/api/applications/confirm",
      headers: asUser(userId),
      payload: { token },
    });
    expect(confirmation.statusCode).toBe(200);
    expect(confirmation.json().ticket_token).toBeTruthy();
  });

  it("keeps the published confirm contract when confirmation grants no event-bearing role", async () => {
    const a = await getApp();
    const appId = await createApplication({ type: "volunteer" });
    const { userId } = await toAcceptedSent(appId);
    const token = await latestConfirmationToken(userId);

    const confirmation = await a.inject({
      method: "POST",
      url: "/api/applications/confirm",
      headers: asUser(userId),
      payload: { token },
    });
    expect(confirmation.statusCode).toBe(200);
    const body = confirmation.json();

    // The already-published app/web clients decode these as strings. Empty
    // values preserve that contract while truthiness still says "no pass".
    expect(body.ticket_token).toBe("");
    expect(body.wallet_token).toBe("");
    expect(body.wallet_token_expires_at).toBe("");
    expect(typeof body.ticket_token).toBe("string");
    expect(typeof body.wallet_token).toBe("string");
    expect(typeof body.wallet_token_expires_at).toBe("string");

    // The app entry signal comes from the same role entitlement as the ticket,
    // with no application-status or legacy fallback involved.
    const me = await a.inject({ method: "GET", url: "/api/me", headers: asUser(userId) });
    expect(me.json().hasEventAccess).toBe(false);
    expect(
      (await a.inject({ method: "GET", url: "/api/me/ticket", headers: asUser(userId) })).json()
        .ticketToken,
    ).toBeNull();
  });

  it("does not early-issue a ticket for a form granting a non-mentor role", async () => {
    const staffRoleId = await createRole([], { name: "Not Mentor" });
    const appId = await createApplication();
    await pool.query(
      `INSERT INTO application_grants_roles (application_id, role_id) VALUES ($1, $2)`,
      [appId, staffRoleId],
    );
    const { userId } = await toAcceptedSent(appId);
    const { rows } = await pool.query(`SELECT token FROM tickets WHERE user_id = $1`, [userId]);
    expect(rows).toHaveLength(0);
  });

  it("confirms via the signed-in owner’s token, issues a permanent ticket, same-key retry is idempotent", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { userId, responseId } = await toAcceptedSent(appId);
    const token = await latestConfirmationToken(userId);

    const check = (id?: number) =>
      a.inject({
        method: "POST",
        url: "/api/applications/confirm/status",
        ...(id == null ? {} : { headers: asUser(id) }),
        payload: { token },
      });
    expect((await check()).statusCode).toBe(401);
    expect((await check(userId)).json()).toEqual({ status: "other" });

    const anonymous = await a.inject({
      method: "POST",
      url: "/api/applications/confirm",
      payload: { token },
    });
    expect(anonymous.statusCode).toBe(401);

    const otherAccount = await a.inject({
      method: "POST",
      url: "/api/applications/confirm",
      headers: asUser(decider),
      payload: { token },
    });
    expect(otherAccount.statusCode).toBe(403);
    expect((await getResponse(responseId)).status).toBe("accepted");

    const first = await a.inject({
      method: "POST",
      url: "/api/applications/confirm",
      headers: { ...asUser(userId), "idempotency-key": "confirm-once" },
      payload: { token },
    });
    expect(first.statusCode).toBe(200);
    expect((await check(userId)).json()).toEqual({ status: "confirmed" });
    expect((await check(decider)).json()).toEqual({ status: "other" });
    expect(first.json().status).toBe("confirmed");
    expect(first.json().already_confirmed).toBe(false);
    expect(first.json().ticket_token.length).toBeGreaterThan(20);

    expect((await getResponse(responseId)).status).toBe("confirmed");
    const { rows: tickets } = await pool.query(
      `SELECT count(*)::int AS n FROM tickets WHERE user_id = $1`,
      [userId],
    );
    expect(tickets[0].n).toBe(1);

    const second = await a.inject({
      method: "POST",
      url: "/api/applications/confirm",
      headers: { ...asUser(userId), "idempotency-key": "confirm-once" },
      payload: { token },
    });
    expect(second.statusCode).toBe(200);
    expect(second.json().already_confirmed).toBe(false);
    expect(second.headers["idempotency-replayed"]).toBe("true");
    expect(second.json().ticket_token).toBe(first.json().ticket_token);

    const used = await a.inject({
      method: "POST",
      url: "/api/applications/confirm",
      headers: asUser(userId),
      payload: { token },
    });
    expect(used.statusCode).toBe(409);
    expect(used.json().error.details.code).toBe("confirmation_used");

    await pool.query("UPDATE application_responses SET status = 'declined' WHERE id = $1", [
      responseId,
    ]);
    expect((await check(userId)).json()).toEqual({ status: "declined" });
    await pool.query("UPDATE application_responses SET status = 'expired' WHERE id = $1", [
      responseId,
    ]);
    expect((await check(userId)).json()).toEqual({ status: "expired" });
  });

  it("hands the email-link confirm a scoped wallet credential, not a session (issue #369)", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { userId } = await toAcceptedSent(appId);
    const token = await latestConfirmationToken(userId);

    const res = await a.inject({
      method: "POST",
      url: "/api/applications/confirm",
      headers: asUser(userId),
      payload: { token },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.user_id).toBe(userId);
    expect(body.masked_email).toMatch(/^[^@]+•••[^@]?@/);
    expect(body.wallet_token.length).toBeGreaterThan(20);
    expect(new Date(body.wallet_token_expires_at).getTime()).toBeGreaterThan(Date.now());

    // The confirm sets no session cookie: the reply is a plain JSON body.
    expect(res.headers["set-cookie"]).toBeUndefined();

    // The scoped token is bound to this user's ticket pass and nothing else.
    const { rows } = await pool.query(
      `SELECT user_id, purpose FROM wallet_access_tokens WHERE token = $1`,
      [body.wallet_token],
    );
    expect(rows[0]).toMatchObject({ user_id: userId, purpose: "ticket" });

    // H53: the link acts for its recipient, and the scoped credential minted
    // with the confirmation adds no row of its own.
    const { rows: auditRows } = await pool.query(
      `SELECT entity_type, action, actor_id, actor_kind FROM audit_log
        WHERE entity_type IN ('application_response', 'wallet_access_token')
          AND action IN ('confirmed', 'issued')`,
    );
    expect(auditRows).toEqual([
      {
        entity_type: "application_response",
        action: "confirmed",
        actor_id: userId,
        actor_kind: "user",
      },
    ]);

    // Replaying the bearer token cannot mint another wallet credential.
    const again = await a.inject({
      method: "POST",
      url: "/api/applications/confirm",
      headers: asUser(userId),
      payload: { token },
    });
    expect(again.statusCode).toBe(409);
    expect(again.json().error.details.code).toBe("confirmation_used");
  });

  it("rejects email mismatch and prevents either link action reversing the other", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const first = await toAcceptedSent(appId);
    const firstToken = await latestConfirmationToken(first.userId);
    await pool.query(
      "UPDATE email_verification_tokens SET type = 'primary_email' WHERE token = $1",
      [firstToken],
    );
    const wrongPurpose = await a.inject({
      method: "POST",
      url: "/api/applications/confirm",
      headers: asUser(first.userId),
      payload: { token: firstToken },
    });
    expect(wrongPurpose.statusCode).toBe(404);
    await pool.query(
      "UPDATE email_verification_tokens SET type = 'spot_confirmation' WHERE token = $1",
      [firstToken],
    );
    await pool.query(
      "UPDATE email_verification_tokens SET email = 'other@example.org' WHERE token = $1",
      [firstToken],
    );
    const mismatch = await a.inject({
      method: "POST",
      url: "/api/applications/confirm",
      headers: asUser(first.userId),
      payload: { token: firstToken },
    });
    expect(mismatch.statusCode).toBe(404);
    expect((await getResponse(first.responseId)).status).toBe("accepted");
    await pool.query(
      "UPDATE email_verification_tokens SET email = (SELECT email FROM users WHERE id = $1) WHERE token = $2",
      [first.userId, firstToken],
    );
    const confirmed = await a.inject({
      method: "POST",
      url: "/api/applications/confirm",
      headers: asUser(first.userId),
      payload: { token: firstToken },
    });
    expect(confirmed.statusCode).toBe(200);
    const reverse = await a.inject({
      method: "POST",
      url: "/api/applications/decline",
      payload: { token: firstToken },
    });
    expect(reverse.statusCode).toBe(409);
    expect(reverse.json().error.details.code).toBe("confirmation_used");
    expect((await getResponse(first.responseId)).status).toBe("confirmed");

    const second = await toAcceptedSent(appId);
    const secondToken = await latestConfirmationToken(second.userId);
    const declined = await a.inject({
      method: "POST",
      url: "/api/applications/decline",
      payload: { token: secondToken },
    });
    expect(declined.statusCode).toBe(200);
    const confirmAfterDecline = await a.inject({
      method: "POST",
      url: "/api/applications/confirm",
      headers: asUser(second.userId),
      payload: { token: secondToken },
    });
    expect(confirmAfterDecline.statusCode).toBe(409);
    expect(confirmAfterDecline.json().error.details.code).toBe("confirmation_used");
    expect((await getResponse(second.responseId)).status).toBe("declined");
  });

  it("confirms via authenticated owner (web), and blocks confirming someone else's", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { userId, responseId } = await toAcceptedSent(appId);

    const stranger = await createUser({ emailVerified: true });
    const forbidden = await a.inject({
      method: "POST",
      url: `/api/me/responses/${responseId}/confirm`,
      headers: asUser(stranger),
    });
    expect(forbidden.statusCode).toBe(403);

    const walletBefore = await a.inject({
      method: "GET",
      url: "/api/me/ticket",
      headers: asUser(userId),
    });
    expect(walletBefore.statusCode).toBe(200);
    expect(walletBefore.json().ticketToken).toBeNull();
    expect(walletBefore.json().acceptedSpots).toEqual([
      expect.objectContaining({ responseId, applicationName: "Participant form" }),
    ]);

    const ok = await a.inject({
      method: "POST",
      url: `/api/me/responses/${responseId}/confirm`,
      headers: asUser(userId),
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().status).toBe("confirmed");

    const walletAfter = await a.inject({
      method: "GET",
      url: "/api/me/ticket",
      headers: asUser(userId),
    });
    expect(walletAfter.json().ticketToken).toBe(ok.json().ticket_token);
    expect(walletAfter.json().acceptedSpots).toEqual([]);
    // H53: accepting one's spot is a decision, audited and on the person's trail.
    expect(await spotAudits(responseId, "confirmed")).toEqual([
      { actor_id: userId, subject_user_id: userId },
    ]);
  });

  it("admin override can confirm on behalf (audited via=admin_override, requires APPLICATIONS_CONFIRM_OVERRIDE)", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { responseId } = await toAcceptedSent(appId);

    // decider (without confirm-override) is rejected
    const forbidden = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/confirm`,
      headers: asUser(decider),
    });
    expect(forbidden.statusCode).toBe(403);

    const res = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/confirm`,
      headers: asUser(confirmOverride),
    });
    expect(res.statusCode).toBe(200);
    const { rows } = await pool.query(
      `SELECT source FROM audit_log WHERE entity_type='application_response' AND entity_id=$1 AND action='confirmed'`,
      [String(responseId)],
    );
    expect(rows[0].source).toBe("admin_override");
  });

  it("decline keeps dietary data intact (so a later re-accept doesn't lose it) and is idempotent", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { userId, responseId } = await toAcceptedSent(appId);
    expect((await getUserSensitive(userId)).food_intolerances).toEqual([7]);

    const res = await a.inject({
      method: "POST",
      url: `/api/me/responses/${responseId}/decline`,
      headers: asUser(userId),
    });
    expect(res.statusCode).toBe(200);
    expect((await getResponse(responseId)).status).toBe("declined");
    const sensitive = await getUserSensitive(userId);
    expect(sensitive.food_intolerances).toEqual([7]);
    expect(sensitive.dietary_data_state).toBe("present");

    const applicant = await a.inject({
      method: "GET",
      url: `/api/applications/${appId}/response`,
      headers: asUser(userId),
    });
    expect(applicant.json().dietary_data_state).toBe("present");

    const staff = await a.inject({
      method: "GET",
      url: `/api/applications/${appId}/responses`,
      headers: asUser(reviewer),
    });
    expect(staff.json().responses[0].dietary_data_state).toBe("present");

    const again = await a.inject({
      method: "POST",
      url: `/api/me/responses/${responseId}/decline`,
      headers: asUser(userId),
    });
    expect(again.json().already_declined).toBe(true);
    // H53: declining one's spot is a decision, audited once and on the person's trail.
    expect(await spotAudits(responseId, "declined")).toEqual([
      { actor_id: userId, subject_user_id: userId },
    ]);
  });

  it("expired window: confirm is a 409, resend gives a fresh token that works", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { userId, responseId } = await toAcceptedSent(appId);
    await expireConfirmationWindow(responseId);

    const token = await latestConfirmationToken(userId);
    const expired = await a.inject({
      method: "POST",
      url: "/api/applications/confirm",
      headers: asUser(userId),
      payload: { token },
    });
    expect(expired.statusCode).toBe(409);
    expect(expired.json().error.details.code).toBe("confirmation_expired");

    const resend = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/resend-decision`,
      headers: asUser(decider),
    });
    expect(resend.statusCode).toBe(200);

    const fresh = await latestConfirmationToken(userId);
    expect(fresh).not.toBe(token);
    const ok = await a.inject({
      method: "POST",
      url: "/api/applications/confirm",
      headers: asUser(userId),
      payload: { token: fresh },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().status).toBe("confirmed");
  });

  it("exposes the confirmation deadline to the applicant and confirmation workspace", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { userId } = await toAcceptedSent(appId);

    const applicant = await a.inject({
      method: "GET",
      url: `/api/applications/${appId}/response`,
      headers: asUser(userId),
    });
    expect(applicant.statusCode).toBe(200);
    expect(applicant.json().confirmation_expires_at).toBeTruthy();

    const staff = await a.inject({
      method: "GET",
      url: `/api/applications/${appId}/responses`,
      headers: asUser(reviewer),
    });
    expect(staff.statusCode).toBe(200);
    expect(staff.json().responses[0].confirmation_expires_at).toBeTruthy();
  });

  it("confirm-link returns the token URL for sent decisions", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { responseId } = await toAcceptedSent(appId);

    const res = await a.inject({
      method: "GET",
      url: `/api/responses/${responseId}/confirm-link`,
      headers: asUser(decider),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().confirm_url).toMatch(/^\/applications\/confirm#token=/);
    expect(typeof res.json().expires_at).toBe("string");
  });

  it("decision email contains an absolute confirmation URL", async () => {
    const appId = await createApplication();
    const { userId } = await toAcceptedSent(appId);

    const { rows: outbox } = await pool.query(
      `SELECT payload FROM notification_outbox WHERE user_id = $1`,
      [userId],
    );
    expect(outbox).toHaveLength(1);
    const details = outbox[0].payload.vars.decisionDetails;
    expect(details).toMatch(/http:\/\/localhost:3001\/applications\/confirm#token=/);
    expect(details).toMatch(/http:\/\/localhost:3001\/applications\/decline#token=/);
    expect(details).toMatch(/you can decline your spot/);
  });

  it("batch decide + batch send processes multiple responses", async () => {
    const a = await getApp();
    const appId = await createApplication({ capacity: 10 });
    const r1 = (await submittedApplicant(appId)).responseId;
    const r2 = (await submittedApplicant(appId)).responseId;

    // batch decide both as accepted
    const batchDecide = await a.inject({
      method: "POST",
      url: "/api/responses/batch/decide",
      headers: asUser(decider),
      payload: { response_ids: [r1, r2], decision: "accepted" },
    });
    expect(batchDecide.statusCode).toBe(200);
    expect(batchDecide.json().processed).toBe(2);

    // batch send both
    const batchSend = await a.inject({
      method: "POST",
      url: "/api/responses/batch/send-decision",
      headers: asUser(decider),
      payload: { response_ids: [r1, r2] },
    });
    expect(batchSend.statusCode).toBe(200);
    expect(batchSend.json().sent).toBe(2);
    expect(batchSend.json().tokens).toHaveLength(2);
    expect(batchSend.json().tokens[0].token).toBeTruthy();
  });

  it("parallel confirms of the same response settle to one confirmed ticket", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { userId, responseId } = await toAcceptedSent(appId);
    const token = await latestConfirmationToken(userId);

    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        a.inject({
          method: "POST",
          url: "/api/applications/confirm",
          headers: asUser(userId),
          payload: { token },
        }),
      ),
    );
    expect(results.filter((r) => r.statusCode === 200)).toHaveLength(1);
    expect(results.filter((r) => r.statusCode === 409)).toHaveLength(4);
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM tickets WHERE user_id = $1`, [
      userId,
    ]);
    expect(rows[0].n).toBe(1);
    const auditRows = await pool.query(
      "SELECT count(*)::int AS n FROM audit_log WHERE entity_type = 'application_response' AND entity_id = $1 AND action = 'confirmed'",
      [responseId],
    );
    expect(auditRows.rows[0].n).toBe(1);
  });

  it("decline via public token transitions from accepted and preserves ticket", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { responseId, userId } = await toAcceptedSent(appId);
    await pool.query(`INSERT INTO tickets (user_id, token) VALUES ($1, $2)`, [
      userId,
      `existing-${crypto.randomUUID()}`,
    ]);
    const { rows } = await pool.query(
      `SELECT t.token FROM email_verification_tokens t
       JOIN application_responses r ON r.confirmation_token_id = t.id
       WHERE r.id = $1`,
      [responseId],
    );
    const token = rows[0].token;

    const res = await a.inject({
      method: "POST",
      url: "/api/applications/decline",
      payload: { token },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe("declined");
    expect(res.json().already_declined).toBe(false);

    const r = await getResponse(responseId);
    expect(r.status).toBe("declined");
    const { rows: tickets } = await pool.query(
      `SELECT count(*)::int AS n FROM tickets WHERE user_id = $1`,
      [userId],
    );
    expect(tickets[0].n).toBe(1); // invariant 7
  });

  it("a used decline link is refused with confirmation_used", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { userId } = await toAcceptedSent(appId);
    const token = await latestConfirmationToken(userId);

    const r1 = await a.inject({
      method: "POST",
      url: "/api/applications/decline",
      payload: { token },
    });
    expect(r1.statusCode).toBe(200);

    const r2 = await a.inject({
      method: "POST",
      url: "/api/applications/decline",
      payload: { token },
    });
    expect(r2.statusCode).toBe(409);
    expect(r2.json().error.details.code).toBe("confirmation_used");
  });
});

describe("cancel after confirming", () => {
  it("decline from confirmed status transitions to declined and keeps sensitive data", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { userId, responseId } = await toAcceptedSent(appId);

    // confirm first
    await a.inject({
      method: "POST",
      url: `/api/me/responses/${responseId}/confirm`,
      headers: asUser(userId),
    });
    expect((await getResponse(responseId)).status).toBe("confirmed");
    expect((await getUserSensitive(userId)).food_intolerances).toEqual([7]);

    // now cancel (decline) after confirming
    const res = await a.inject({
      method: "POST",
      url: `/api/me/responses/${responseId}/decline`,
      headers: asUser(userId),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe("declined");
    expect((await getResponse(responseId)).status).toBe("declined");
    expect((await getUserSensitive(userId)).food_intolerances).toEqual([7]);
  });

  it("admin override can decline a confirmed response and it's idempotent", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { userId, responseId } = await toAcceptedSent(appId);

    await a.inject({
      method: "POST",
      url: `/api/me/responses/${responseId}/confirm`,
      headers: asUser(userId),
    });
    expect((await getResponse(responseId)).status).toBe("confirmed");

    const adminCancel = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/decline`,
      headers: asUser(confirmOverride),
    });
    expect(adminCancel.statusCode).toBe(200);
    expect(adminCancel.json().status).toBe("declined");

    const again = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/decline`,
      headers: asUser(confirmOverride),
    });
    expect(again.json().already_declined).toBe(true);
  });

  it("decline from confirmed preserves the ticket (invariant 7)", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { userId, responseId } = await toAcceptedSent(appId);

    await a.inject({
      method: "POST",
      url: `/api/me/responses/${responseId}/confirm`,
      headers: asUser(userId),
    });
    const { rows: before } = await pool.query(
      `SELECT count(*)::int AS n FROM tickets WHERE user_id = $1`,
      [userId],
    );
    expect(before[0].n).toBe(1);

    await a.inject({
      method: "POST",
      url: `/api/me/responses/${responseId}/decline`,
      headers: asUser(userId),
    });

    const { rows: after } = await pool.query(
      `SELECT count(*)::int AS n FROM tickets WHERE user_id = $1`,
      [userId],
    );
    expect(after[0].n).toBe(1); // ticket is permanent, never voided
  });

  it("401 for anonymous decline", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { responseId } = await toAcceptedSent(appId);

    const res = await a.inject({
      method: "POST",
      url: `/api/me/responses/${responseId}/decline`,
    });
    expect(res.statusCode).toBe(401);
  });
});

describe("re-accept (admin)", () => {
  it("re-accepts a declined response, issues a fresh token and email", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { userId, responseId } = await toAcceptedSent(appId);

    // decline
    await a.inject({
      method: "POST",
      url: `/api/me/responses/${responseId}/decline`,
      headers: asUser(userId),
    });
    expect((await getResponse(responseId)).status).toBe("declined");

    // admin re-accepts
    const res = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/re-accept`,
      headers: asUser(decider),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().confirmationToken).toBeTruthy();

    const r = await getResponse(responseId);
    expect(r.status).toBe("accepted");
    expect(r.declined_at).toBeNull();
    // decline never wiped the data, so a re-accept still has it to confirm with
    expect((await getUserSensitive(userId)).dietary_data_state).toBe("present");
    expect((await getUserSensitive(userId)).food_intolerances).toEqual([7]);

    // A fresh decision notification was enqueued for every default-enabled
    // channel. The email row still carries the confirmation links.
    const { rows: outbox } = await pool.query(
      `SELECT channel, payload FROM notification_outbox WHERE user_id = $1 ORDER BY id`,
      [userId],
    );
    expect(outbox.slice(-3).map((row) => row.channel)).toEqual(["in_app", "email", "push"]);
    expect(outbox.slice(-3).every((row) => row.payload.template === "application.decision")).toBe(
      true,
    );
    const email = outbox.slice(-3).find((row) => row.channel === "email");
    expect(email?.payload.vars.decisionDetails).toContain("/applications/confirm#token=");

    const inbox = await a.inject({
      method: "GET",
      url: "/api/me/notifications",
      headers: asUser(userId),
    });
    expect(inbox.statusCode).toBe(200);
    expect(inbox.json().total).toBe(1);
    expect(inbox.json().items[0].payload.subject).toBe(
      "Your application to hackOS has been accepted",
    );

    // the new token can confirm
    const token = await latestConfirmationToken(userId);
    const confirm = await a.inject({
      method: "POST",
      url: "/api/applications/confirm",
      headers: asUser(userId),
      payload: { token },
    });
    expect(confirm.statusCode).toBe(200);
    expect(confirm.json().status).toBe("confirmed");
  });

  it("replays a keyed re-accept without duplicating notifications", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { userId, responseId } = await toAcceptedSent(appId);

    await a.inject({
      method: "POST",
      url: `/api/me/responses/${responseId}/decline`,
      headers: asUser(userId),
    });

    const key = `re-accept-${crypto.randomUUID()}`;
    const first = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/re-accept`,
      headers: { ...asUser(decider), "Idempotency-Key": key },
    });
    expect(first.statusCode).toBe(200);

    const replay = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/re-accept`,
      headers: { ...asUser(decider), "Idempotency-Key": key },
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.headers["idempotency-replayed"]).toBe("true");
    expect(replay.json()).toEqual(first.json());

    const { rows } = await pool.query(
      `SELECT channel FROM notification_outbox WHERE user_id = $1 ORDER BY id`,
      [userId],
    );
    expect(rows.map((row) => row.channel)).toEqual(["email", "in_app", "email", "push"]);
  });

  it("does not issue a ticket on re-accept until the response is confirmed again", async () => {
    const a = await getApp();
    const mentorRoleId = await createRole([], { name: "Mentor" });
    const appId = await createApplication();
    await pool.query(
      `INSERT INTO application_grants_roles (application_id, role_id) VALUES ($1, $2)`,
      [appId, mentorRoleId],
    );
    const { userId, responseId } = await toAcceptedSent(appId);

    await a.inject({
      method: "POST",
      url: `/api/me/responses/${responseId}/decline`,
      headers: asUser(userId),
    });

    const res = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/re-accept`,
      headers: asUser(decider),
    });
    expect(res.statusCode).toBe(200);

    const { rows } = await pool.query(`SELECT token FROM tickets WHERE user_id = $1`, [userId]);
    expect(rows).toHaveLength(0);

    const token = await latestConfirmationToken(userId);
    const confirmation = await a.inject({
      method: "POST",
      url: "/api/applications/confirm",
      headers: asUser(userId),
      payload: { token },
    });
    expect(confirmation.statusCode).toBe(200);
    expect(confirmation.json().ticket_token).toBeTruthy();
  });

  it("declining after confirmation removes the role the form granted on confirm (H15, H8)", async () => {
    const a = await getApp();
    const mentorRoleId = await createRole([], { name: "Mentor" });
    const appId = await createApplication();
    await pool.query(
      `INSERT INTO application_grants_roles (application_id, role_id) VALUES ($1, $2)`,
      [appId, mentorRoleId],
    );
    const { userId, responseId } = await toAcceptedSent(appId);
    const token = await latestConfirmationToken(userId);
    await a.inject({
      method: "POST",
      url: "/api/applications/confirm",
      headers: asUser(userId),
      payload: { token },
    });
    expect(
      (
        await pool.query(`SELECT 1 FROM user_roles WHERE user_id = $1 AND role_id = $2`, [
          userId,
          mentorRoleId,
        ])
      ).rowCount,
    ).toBe(1);

    const res = await a.inject({
      method: "POST",
      url: `/api/me/responses/${responseId}/decline`,
      headers: asUser(userId),
    });
    expect(res.statusCode).toBe(200);
    expect(
      (
        await pool.query(`SELECT 1 FROM user_roles WHERE user_id = $1 AND role_id = $2`, [
          userId,
          mentorRoleId,
        ])
      ).rowCount,
    ).toBe(0);
  });

  it("re-accepts a rejected response (sent)", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { responseId } = await submittedApplicant(appId);

    await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/decide`,
      headers: asUser(decider),
      payload: { decision: "rejected" },
    });
    await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/send-decision`,
      headers: asUser(decider),
    });
    expect((await getResponse(responseId)).status).toBe("rejected");

    const res = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/re-accept`,
      headers: asUser(decider),
    });
    expect(res.statusCode).toBe(200);
    expect((await getResponse(responseId)).status).toBe("accepted");
  });

  it("403 without APPLICATIONS_DECIDE capability", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { responseId } = await toAcceptedSent(appId);

    const res = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/re-accept`,
      headers: asUser(reviewer), // reviewer lacks APPLICATIONS_DECIDE
    });
    expect(res.statusCode).toBe(403);
  });

  it("409 on re-accept when capacity is full", async () => {
    const a = await getApp();
    const appId = await createApplication({ capacity: 1 });
    const a1 = await toAcceptedSent(appId);
    // confirm a1 then cancel, freeing the slot temporarily
    await a.inject({
      method: "POST",
      url: `/api/me/responses/${a1.responseId}/confirm`,
      headers: asUser(a1.userId),
    });
    await a.inject({
      method: "POST",
      url: `/api/me/responses/${a1.responseId}/decline`,
      headers: asUser(a1.userId),
    });

    // another applicant fills the slot
    const a2 = await toAcceptedSent(appId);
    await a.inject({
      method: "POST",
      url: `/api/me/responses/${a2.responseId}/confirm`,
      headers: asUser(a2.userId),
    });

    // re-accept a1 should fail — a2 holds the only slot
    const res = await a.inject({
      method: "POST",
      url: `/api/responses/${a1.responseId}/re-accept`,
      headers: asUser(decider),
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.details.code).toBe("capacity_full");
  });
});

describe("batch send only sends never-sent decisions (no double-send)", () => {
  it("batch send skips an already-sent accepted response instead of resending it", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { userId, responseId } = await toAcceptedSent(appId);

    const { rows: before } = await pool.query(
      `SELECT count(*)::int AS n FROM notification_outbox WHERE user_id = $1`,
      [userId],
    );

    const res = await a.inject({
      method: "POST",
      url: "/api/responses/batch/send-decision",
      headers: asUser(decider),
      payload: { response_ids: [responseId] },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().sent).toBe(0);
    expect(res.json().skipped).toHaveLength(1);
    expect(res.json().skipped[0].reason).toMatch(/nothing to send/);

    // no second email was enqueued
    const { rows: after } = await pool.query(
      `SELECT count(*)::int AS n FROM notification_outbox WHERE user_id = $1`,
      [userId],
    );
    expect(after[0].n).toBe(before[0].n);
  });

  it("batch send skips an already-rejected response instead of resending it", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { responseId } = await submittedApplicant(appId);
    await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/decide`,
      headers: asUser(decider),
      payload: { decision: "rejected" },
    });
    await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/send-decision`,
      headers: asUser(decider),
    });
    expect((await getResponse(responseId)).status).toBe("rejected");

    const res = await a.inject({
      method: "POST",
      url: "/api/responses/batch/send-decision",
      headers: asUser(decider),
      payload: { response_ids: [responseId] },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().sent).toBe(0);
    expect(res.json().skipped).toHaveLength(1);
  });
});

describe("resend-decision (explicit re-send, separate from batch send)", () => {
  it("resends an already-sent accepted response's email", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { userId, responseId } = await toAcceptedSent(appId);

    const res = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/resend-decision`,
      headers: asUser(decider),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().confirmationToken).toBeTruthy();

    const { rows: outbox } = await pool.query(
      `SELECT count(*)::int AS n FROM notification_outbox WHERE user_id = $1`,
      [userId],
    );
    expect(outbox[0].n).toBeGreaterThanOrEqual(2);
  });

  it("resends an expired response (second chance)", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { responseId } = await toAcceptedSent(appId);
    await expireConfirmationWindow(responseId);

    const res = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/resend-decision`,
      headers: asUser(decider),
    });
    expect(res.statusCode).toBe(200);
    const r = await getResponse(responseId);
    expect(r.status).toBe("accepted"); // resend flipped it back
  });

  it("resends an already-rejected response's email", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { responseId } = await submittedApplicant(appId);
    await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/decide`,
      headers: asUser(decider),
      payload: { decision: "rejected" },
    });
    const sent = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/send-decision`,
      headers: asUser(decider),
    });
    expect(sent.statusCode).toBe(200);

    const res = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/resend-decision`,
      headers: asUser(decider),
    });
    expect(res.statusCode).toBe(200);
    expect((await getResponse(responseId)).status).toBe("rejected");
  });

  it("batch resend-decision re-sends accepted/rejected/expired but skips others", async () => {
    const a = await getApp();
    const appId = await createApplication({ capacity: 10 });
    const acceptedSent = await toAcceptedSent(appId);
    const stillInternal = await submittedApplicant(appId);
    await a.inject({
      method: "POST",
      url: `/api/responses/${stillInternal.responseId}/decide`,
      headers: asUser(decider),
      payload: { decision: "accepted" },
    });

    const res = await a.inject({
      method: "POST",
      url: "/api/responses/batch/resend-decision",
      headers: asUser(decider),
      payload: { response_ids: [acceptedSent.responseId, stillInternal.responseId] },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().processed).toBe(1);
    expect(res.json().skipped).toHaveLength(1);
    expect(res.json().skipped[0].id).toBe(stillInternal.responseId);
  });
});

describe("revert to review", () => {
  it("batch reverts internal and sent decisions to review", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const internal = await submittedApplicant(appId);
    await a.inject({
      method: "POST",
      url: `/api/responses/${internal.responseId}/decide`,
      headers: asUser(decider),
      payload: { decision: "rejected" },
    });
    const sent = await toAcceptedSent(appId);

    const res = await a.inject({
      method: "POST",
      url: "/api/responses/batch/revert-decision",
      headers: asUser(decider),
      payload: {
        response_ids: [internal.responseId, sent.responseId],
        decision: "review",
      },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().processed).toBe(2);
    expect((await getResponse(internal.responseId)).status).toBe("review");
    expect((await getResponse(sent.responseId)).status).toBe("review");
  });
});

describe("decision pool", () => {
  it("returns grouped counts for accepted/rejected/declined", async () => {
    const a = await getApp();
    const appId = await createApplication();
    await toAcceptedSent(appId);

    const res = await a.inject({
      method: "GET",
      url: `/api/applications/${appId}/decision-pool`,
      headers: asUser(reviewer),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().accepted.sent).toHaveLength(1);
    expect(res.json().accepted.unsent).toHaveLength(0);
    expect(res.json().rejected.sent).toHaveLength(0);
    expect(res.json().rejected.unsent).toHaveLength(0);
    expect(res.json().declined.manual).toHaveLength(0);
    expect(res.json().declined.expired).toHaveLength(0);
  });

  it("loads all decision statuses in a single pool query", async () => {
    const a = await getApp();
    const appId = await createApplication();
    await toAcceptedSent(appId);
    const querySpy = vi.spyOn(pool, "query");
    try {
      const res = await a.inject({
        method: "GET",
        url: `/api/applications/${appId}/decision-pool`,
        headers: asUser(reviewer),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().accepted.sent).toHaveLength(1);
      expect(
        querySpy.mock.calls.filter(([sql]) => String(sql).includes("COALESCE(avg(ar.score)")),
      ).toHaveLength(1);
    } finally {
      querySpy.mockRestore();
    }
  });

  it("403 without APPLICATIONS_REVIEW", async () => {
    const a = await getApp();
    const appId = await createApplication();

    const res = await a.inject({
      method: "GET",
      url: `/api/applications/${appId}/decision-pool`,
    });
    expect(res.statusCode).toBe(401);
  });
});

describe("email confirmation deadline", () => {
  it.each([
    ["es", "ha sido aceptada", "Confirma tu plaza antes del", "Confirmar mi plaza"],
    ["gl", "foi aceptada", "Confirma a túa praza antes do", "Confirmar a miña praza"],
    ["en", "has been accepted", "Confirm your spot before", "Confirm my spot"],
  ])("localizes acceptance, exact expiry and action links in %s (H14/H15)", async (language, outcome, deadline, action) => {
    const a = await getApp();
    await pool.query(
      "INSERT INTO event_config (id, name, timezone) VALUES (1, 'HackUDC 2027', 'Europe/Madrid')",
    );
    const appId = await createApplication({ confirmation_window_hours: 1, name: "Participants" });
    const { userId, responseId } = await submittedApplicant(appId);
    await pool.query("UPDATE users SET language = $1 WHERE id = $2", [language, userId]);
    await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/decide`,
      headers: asUser(decider),
      payload: { decision: "accepted" },
    });
    const sent = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/send-decision`,
      headers: asUser(decider),
    });
    expect(sent.statusCode).toBe(200);
    const { rows } = await pool.query(
      "SELECT payload FROM notification_outbox WHERE user_id = $1 AND channel = 'email'",
      [userId],
    );
    const { renderEmailTemplate, normalizeLanguage } = await import(
      "../../src/modules/notifications/templates.js"
    );
    const rendered = renderEmailTemplate(rows[0].payload, normalizeLanguage(language));
    expect(rendered.text).toContain(outcome);
    expect(rows[0].payload.vars.eventName).toBe("HackUDC 2027");
    expect(rows[0].payload.vars.applicationName).toBe("Participants");
    expect(rendered.subject).toContain("HackUDC 2027");
    expect(rendered.subject).not.toContain("Participants");
    expect(rendered.text).toContain("Participants");
    expect(rendered.text).toContain("HackUDC 2027");
    expect(rendered.text).toContain(deadline);
    const { rows: tokens } = await pool.query(
      "SELECT expires_at FROM email_verification_tokens WHERE user_id = $1 AND type = 'spot_confirmation' AND used_at IS NULL",
      [userId],
    );
    expect(rows[0].payload.vars.confirmationExpiresAt).toBe(tokens[0].expires_at.toISOString());
    const formattedDeadline = new Intl.DateTimeFormat(language, {
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: rows[0].payload.vars.confirmationTimeZone,
      timeZoneName: "short",
    }).format(tokens[0].expires_at);
    expect(rendered.text).toContain(formattedDeadline);
    expect(rendered.text).toContain(action);
    expect(rendered.text).not.toContain("{{");
    expect(rendered.html).toContain("/applications/confirm#token=");
    expect(rendered.html).toContain("/applications/decline#token=");
    expect(rendered.text.indexOf(deadline)).toBeLessThan(rendered.text.indexOf(action));
    if (language !== "en") {
      expect(rendered.text).not.toContain("accepted");
      expect(rendered.text).not.toContain("You have");
    }
  });

  it("decision email contains a localized absolute deadline", async () => {
    const appId = await createApplication();
    const { userId } = await toAcceptedSent(appId);

    const { rows: outbox } = await pool.query(
      `SELECT payload FROM notification_outbox WHERE user_id = $1`,
      [userId],
    );
    const details = outbox[0].payload.vars.decisionDetails;
    expect(details).toMatch(/Confirm your spot before /);
    expect(details).toContain(new Date().getUTCFullYear().toString());
  });
});

describe("revoke spot + batch actions (M2)", () => {
  async function confirm(userId: number): Promise<void> {
    const a = await getApp();
    const token = await latestConfirmationToken(userId);
    await a.inject({
      method: "POST",
      url: "/api/applications/confirm",
      headers: asUser(userId),
      payload: { token },
    });
  }

  it("revokes an already-CONFIRMED spot back to rejected and keeps sensitive data (in case of re-accept)", async () => {
    const a = await getApp();
    const appId = await createApplication({ capacity: 1 });
    const { userId, responseId } = await toAcceptedSent(appId);
    await confirm(userId);
    expect((await getResponse(responseId)).status).toBe("confirmed");

    const res = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/revoke-spot`,
      headers: asUser(decider),
    });
    expect(res.statusCode).toBe(200);
    expect((await getResponse(responseId)).status).toBe("rejected");
    const sensitive = await getUserSensitive(userId);
    expect(sensitive.food_intolerances).toEqual([7]);

    // The freed capacity slot lets someone else be accepted.
    const other = await toAcceptedSent(appId);
    expect((await getResponse(other.responseId)).status).toBe("accepted");
  });

  it("revoking a confirmed spot removes the role the form granted on confirm (H8)", async () => {
    const a = await getApp();
    const mentorRoleId = await createRole([], { name: "Mentor" });
    const appId = await createApplication({ capacity: 1 });
    await pool.query(
      `INSERT INTO application_grants_roles (application_id, role_id) VALUES ($1, $2)`,
      [appId, mentorRoleId],
    );
    const { userId, responseId } = await toAcceptedSent(appId);
    await confirm(userId);
    expect(
      (
        await pool.query(`SELECT 1 FROM user_roles WHERE user_id = $1 AND role_id = $2`, [
          userId,
          mentorRoleId,
        ])
      ).rowCount,
    ).toBe(1);

    const res = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/revoke-spot`,
      headers: asUser(decider),
    });
    expect(res.statusCode).toBe(200);
    expect(
      (
        await pool.query(`SELECT 1 FROM user_roles WHERE user_id = $1 AND role_id = $2`, [
          userId,
          mentorRoleId,
        ])
      ).rowCount,
    ).toBe(0);
  });

  it("revoking a confirmed spot leaves a manually-assigned copy of the same role alone", async () => {
    const a = await getApp();
    const mentorRoleId = await createRole([], { name: "Mentor" });
    const appId = await createApplication({ capacity: 1 });
    await pool.query(
      `INSERT INTO application_grants_roles (application_id, role_id) VALUES ($1, $2)`,
      [appId, mentorRoleId],
    );
    const { userId, responseId } = await toAcceptedSent(appId);
    await confirm(userId);
    // An admin separately grants the same role manually for an unrelated reason.
    await pool.query(
      `UPDATE user_roles SET source = 'manual' WHERE user_id = $1 AND role_id = $2`,
      [userId, mentorRoleId],
    );

    const res = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/revoke-spot`,
      headers: asUser(decider),
    });
    expect(res.statusCode).toBe(200);
    expect(
      (
        await pool.query(`SELECT 1 FROM user_roles WHERE user_id = $1 AND role_id = $2`, [
          userId,
          mentorRoleId,
        ])
      ).rowCount,
    ).toBe(1);
  });

  it("batch re-accepts declined/rejected/expired and reports skips for the rest", async () => {
    const a = await getApp();
    const appId = await createApplication();

    // One rejected (revoked), one still in review (should be skipped).
    const revoked = await toAcceptedSent(appId);
    await a.inject({
      method: "POST",
      url: `/api/responses/${revoked.responseId}/revoke-spot`,
      headers: asUser(decider),
    });
    const inReview = await submittedApplicant(appId);

    const res = await a.inject({
      method: "POST",
      url: "/api/responses/batch/re-accept",
      headers: asUser(decider),
      payload: { response_ids: [revoked.responseId, inReview.responseId] },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().processed).toBe(1);
    expect(res.json().skipped).toHaveLength(1);
    expect(res.json().skipped[0].id).toBe(inReview.responseId);
    expect((await getResponse(revoked.responseId)).status).toBe("accepted");
  });

  it("batch revoke-spot moves accepted/confirmed → rejected in one call", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const one = await toAcceptedSent(appId);
    const two = await toAcceptedSent(appId);
    await confirm(two.userId);

    const res = await a.inject({
      method: "POST",
      url: "/api/responses/batch/revoke-spot",
      headers: asUser(decider),
      payload: { response_ids: [one.responseId, two.responseId] },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().processed).toBe(2);
    expect((await getResponse(one.responseId)).status).toBe("rejected");
    expect((await getResponse(two.responseId)).status).toBe("rejected");
  });

  it("lists a user's applications for staff with real status (M3.3)", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { userId, responseId } = await submittedApplicant(appId);
    // internal accept — applicant would see 'review', staff must see the truth.
    await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/decide`,
      headers: asUser(decider),
      payload: { decision: "accepted" },
    });

    const reader = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_REVIEW]);
    const res = await a.inject({
      method: "GET",
      url: `/api/users/${userId}/applications`,
      headers: asUser(reader),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().responses).toHaveLength(1);
    expect(res.json().responses[0].status).toBe("accepted_internal");
    expect(res.json().responses[0].application_id).toBe(appId);

    // Without applications:review it's forbidden (the tab shows a gated state).
    const pleb = await createUser();
    expect(
      (
        await a.inject({
          method: "GET",
          url: `/api/users/${userId}/applications`,
          headers: asUser(pleb),
        })
      ).statusCode,
    ).toBe(403);
  });

  it("requires APPLICATIONS_DECIDE for revoke + batch routes", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { responseId } = await toAcceptedSent(appId);
    expect(
      (
        await a.inject({
          method: "POST",
          url: `/api/responses/${responseId}/revoke-spot`,
          headers: asUser(reviewer),
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await a.inject({
          method: "POST",
          url: "/api/responses/batch/re-accept",
          headers: asUser(reviewer),
          payload: { response_ids: [responseId] },
        })
      ).statusCode,
    ).toBe(403);
  });
});

describe("decision waves (H14)", () => {
  it("keeps decisions internal until their wave is sent and supports moving them", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const headers = asUser(decider);
    const first = await createResponse(await createUser(), appId, { status: "accepted_internal" });
    const create = await a.inject({
      method: "POST",
      url: `/api/applications/${appId}/decision-waves`,
      headers,
      payload: { active_wave: 1 },
    });
    expect(create.statusCode, create.body).toBe(200);
    expect(create.json()).toEqual({ active_decision_wave: 2 });

    const second = await createResponse(await createUser(), appId, { status: "accepted_internal" });
    const third = await createResponse(await createUser(), appId, { status: "accepted_internal" });
    const move = await a.inject({
      method: "POST",
      url: `/api/applications/${appId}/decision-waves/move`,
      headers,
      payload: { response_ids: [second], from_wave: 2, to_wave: 1 },
    });
    expect(move.statusCode, move.body).toBe(200);
    expect(move.json()).toEqual({ processed: 1 });

    const sent = await a.inject({
      method: "POST",
      url: `/api/applications/${appId}/send-decisions`,
      headers,
      payload: { wave: 1 },
    });
    expect(sent.statusCode, sent.body).toBe(200);
    expect(sent.json().sent).toBe(2);
    expect((await getResponse(first)).status).toBe("accepted");
    expect((await getResponse(second)).status).toBe("accepted");
    expect((await getResponse(third)).status).toBe("accepted_internal");
    const final = await a.inject({
      method: "POST",
      url: `/api/responses/${third}/send-decision`,
      headers,
    });
    expect(final.statusCode, final.body).toBe(200);
    const next = await a.inject({
      method: "GET",
      url: `/api/applications/${appId}/responses`,
      headers,
    });
    expect(next.json().active_decision_wave).toBe(3);
    const fresh = await createResponse(await createUser(), appId, { status: "accepted_internal" });
    const reopen = await a.inject({
      method: "POST",
      url: `/api/applications/${appId}/decision-waves/move`,
      headers,
      payload: { response_ids: [fresh], from_wave: 3, to_wave: 2 },
    });
    expect(reopen.statusCode).toBe(409);
    const list = await a.inject({
      method: "GET",
      url: `/api/applications/${appId}/responses`,
      headers,
    });
    expect(list.json().responses).toContainEqual(
      expect.objectContaining({ id: fresh, status: "accepted_internal", decision_wave: 3 }),
    );
  });

  it("places a decision in an earlier wave directly", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const headers = asUser(decider);
    await createResponse(await createUser(), appId, { status: "accepted_internal" });
    await a.inject({
      method: "POST",
      url: `/api/applications/${appId}/decision-waves`,
      headers,
      payload: { active_wave: 1 },
    });
    const accepted = await createResponse(await createUser(), appId, { status: "review" });
    const reserved = await createResponse(await createUser(), appId, { status: "review" });
    const rejected = await createResponse(await createUser(), appId, { status: "review" });

    const decide = await a.inject({
      method: "POST",
      url: `/api/responses/${accepted}/decide`,
      headers,
      payload: { decision: "accepted", wave: 1 },
    });
    expect(decide.statusCode, decide.body).toBe(200);
    expect(decide.json()).toMatchObject({ status: "accepted_internal", decision_wave: 1 });
    const waitlist = await a.inject({
      method: "POST",
      url: `/api/responses/${reserved}/waitlist`,
      headers,
      payload: { wave: 1 },
    });
    expect(waitlist.json()).toMatchObject({ status: "waitlist_internal", decision_wave: 1 });
    const plain = await a.inject({
      method: "POST",
      url: `/api/responses/${rejected}/decide`,
      headers,
      payload: { decision: "rejected" },
    });
    expect(plain.json()).toMatchObject({ decision_wave: 2 });
    const missing = await a.inject({
      method: "POST",
      url: `/api/responses/batch/decide`,
      headers,
      payload: { response_ids: [rejected], decision: "accepted", wave: 9 },
    });
    expect(missing.json().skipped ?? missing.json().failed).toBeTruthy();
  });

  it("returns several responses to draft in one batch", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const first = await createResponse(await createUser(), appId, { status: "review" });
    const second = await createResponse(await createUser(), appId, { status: "review" });
    const res = await a.inject({
      method: "POST",
      url: "/api/responses/batch/return-to-draft",
      headers: { ...asUser(decider), "idempotency-key": "batch-draft-1" },
      payload: { response_ids: [first, second], allow_resubmit_after_close: true },
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ processed: 2, skipped: [] });
    expect((await getResponse(first)).status).toBe("draft");
    expect((await getResponse(second)).status).toBe("draft");
  });

  it("falls back to an earlier pending wave after sending, and starts a new one only at zero", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const headers = asUser(decider);
    const earlier = await createResponse(await createUser(), appId, {
      status: "accepted_internal",
    });
    await a.inject({
      method: "POST",
      url: `/api/applications/${appId}/decision-waves`,
      headers,
      payload: { active_wave: 1 },
    });
    const latest = await createResponse(await createUser(), appId, { status: "accepted_internal" });
    const activeWave = async () =>
      (
        await a.inject({ method: "GET", url: `/api/applications/${appId}/responses`, headers })
      ).json().active_decision_wave;
    expect(await activeWave()).toBe(2);
    const send = (id: number) =>
      a.inject({ method: "POST", url: `/api/responses/${id}/send-decision`, headers });
    expect((await send(latest)).statusCode).toBe(200);
    expect(await activeWave()).toBe(1);
    expect((await send(earlier)).statusCode).toBe(200);
    expect(await activeWave()).toBe(3);
  });

  it("deletes the empty active wave and releases its number", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const headers = asUser(decider);
    const url = `/api/applications/${appId}/decision-waves`;
    await createResponse(await createUser(), appId, { status: "accepted_internal" });
    const before = await a.inject({
      method: "POST",
      url: `${url}/delete`,
      headers,
      payload: { wave: 1, active_wave: 1 },
    });
    expect(before.statusCode).toBe(409);
    await a.inject({ method: "POST", url, headers, payload: { active_wave: 1 } });
    const full = await a.inject({
      method: "POST",
      url: `${url}/delete`,
      headers,
      payload: { wave: 1, active_wave: 2 },
    });
    expect(full.statusCode).toBe(409);
    const gone = await a.inject({
      method: "POST",
      url: `${url}/delete`,
      headers,
      payload: { wave: 2, active_wave: 2 },
    });
    expect(gone.statusCode, gone.body).toBe(200);
    expect(gone.json()).toEqual({ active_decision_wave: 1 });
    const again = await a.inject({ method: "POST", url, headers, payload: { active_wave: 1 } });
    expect(again.json()).toEqual({ active_decision_wave: 2 });
  });

  it("can resume an earlier wave and still allocate a new number", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const route = `/api/applications/${appId}`;
    const headers = asUser(decider);
    const earlier = await createResponse(await createUser(), appId, {
      status: "accepted_internal",
    });
    const create = async (active_wave: number) =>
      a.inject({
        method: "POST",
        url: `${route}/decision-waves`,
        headers,
        payload: { active_wave },
      });
    expect((await create(1)).json().active_decision_wave).toBe(2);
    const later = await createResponse(await createUser(), appId, { status: "accepted_internal" });
    const reactivated = await a.inject({
      method: "POST",
      url: `${route}/decision-waves/activate`,
      headers,
      payload: { active_wave: 2, wave: 1 },
    });
    expect(reactivated.statusCode, reactivated.body).toBe(200);
    const candidate = await createResponse(await createUser(), appId, { status: "review" });
    const reject = await a.inject({
      method: "POST",
      url: `/api/responses/${candidate}/decide`,
      headers,
      payload: { decision: "rejected" },
    });
    expect(reject.statusCode, reject.body).toBe(200);
    const listed = await a.inject({ method: "GET", url: `${route}/responses`, headers });
    expect(listed.json().active_decision_wave).toBe(1);
    expect(listed.json().responses).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: earlier, decision_wave: 1 }),
        expect.objectContaining({ id: later, decision_wave: 2 }),
        expect.objectContaining({ id: candidate, decision_wave: 1, status: "rejected_internal" }),
      ]),
    );

    const sent = await a.inject({
      method: "POST",
      url: `${route}/send-decisions`,
      headers,
      payload: { wave: 2 },
    });
    expect(sent.statusCode, sent.body).toBe(200);
    expect(sent.json().sent).toBe(1);
    expect((await getResponse(candidate)).status).toBe("rejected_internal");
    expect((await create(1)).json().active_decision_wave).toBe(3);
  });
});

describe("decision batches at scale (H14, H15)", () => {
  async function decideAndSend(responseId: number, decision: "accepted" | "rejected") {
    const a = await getApp();
    await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/decide`,
      headers: asUser(decider),
      payload: { decision },
    });
    await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/send-decision`,
      headers: asUser(decider),
    });
  }

  async function tokenStateOf(responseId: number): Promise<{ used: boolean }> {
    const { rows } = await pool.query(
      `SELECT t.used_at FROM application_responses r
         JOIN email_verification_tokens t ON t.id = r.confirmation_token_id
        WHERE r.id = $1`,
      [responseId],
    );
    return { used: rows[0].used_at !== null };
  }

  it("accepting a user on a second form keeps the first form's confirmation link valid", async () => {
    const a = await getApp();
    const firstApp = await createApplication();
    const secondApp = await createApplication();
    const userId = await createUser({ emailVerified: true });
    const responseIds: number[] = [];
    for (const appId of [firstApp, secondApp]) {
      await a.inject({
        method: "PUT",
        url: `/api/applications/${appId}/response`,
        headers: asUser(userId),
        payload: { responses: { motivation: "yes" } },
      });
      await a.inject({
        method: "POST",
        url: `/api/applications/${appId}/response/submit`,
        headers: asUser(userId),
        payload: { food_intolerances: [], shirt_size: "M" },
      });
      const { rows } = await pool.query(
        `SELECT id FROM application_responses WHERE user_id = $1 AND application_id = $2`,
        [userId, appId],
      );
      responseIds.push(rows[0].id);
    }

    await decideAndSend(responseIds[0] as number, "accepted");
    await decideAndSend(responseIds[1] as number, "accepted");

    expect(await tokenStateOf(responseIds[0] as number)).toEqual({ used: false });
    expect(await tokenStateOf(responseIds[1] as number)).toEqual({ used: false });
  });

  it("resending an expired acceptance re-checks capacity", async () => {
    const a = await getApp();
    const appId = await createApplication({ capacity: 1 });
    const expired = await toAcceptedSent(appId);
    await expireConfirmationWindow(expired.responseId);
    // What the expiry worker does once the window has passed (H15).
    await pool.query(`UPDATE application_responses SET status = 'expired' WHERE id = $1`, [
      expired.responseId,
    ]);
    const taker = await toAcceptedSent(appId); // takes the freed slot
    expect((await getResponse(taker.responseId)).status).toBe("accepted");

    const res = await a.inject({
      method: "POST",
      url: `/api/responses/${expired.responseId}/resend-decision`,
      headers: asUser(decider),
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.details.code).toBe("capacity_full");
    expect((await getResponse(expired.responseId)).status).toBe("expired");
  });

  it("replays a keyed resend instead of emailing and rotating the link again", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { userId, responseId } = await toAcceptedSent(appId);
    const key = `resend-${crypto.randomUUID()}`;

    const first = await a.inject({
      method: "POST",
      url: "/api/responses/batch/resend-decision",
      headers: { ...asUser(decider), "Idempotency-Key": key },
      payload: { response_ids: [responseId] },
    });
    expect(first.statusCode).toBe(200);
    const tokenAfterFirst = await latestConfirmationToken(userId);

    const replay = await a.inject({
      method: "POST",
      url: "/api/responses/batch/resend-decision",
      headers: { ...asUser(decider), "Idempotency-Key": key },
      payload: { response_ids: [responseId] },
    });
    expect(replay.headers["idempotency-replayed"]).toBe("true");
    expect(await latestConfirmationToken(userId)).toBe(tokenAfterFirst);
    const { rows } = await pool.query(
      `SELECT count(*)::int AS n FROM notification_outbox WHERE user_id = $1`,
      [userId],
    );
    expect(rows[0].n).toBe(2); // the original send + one resend
  });

  it("processes ids in the caller's order and reports stable skip codes", async () => {
    const a = await getApp();
    const appId = await createApplication({ capacity: 1 });
    const first = await submittedApplicant(appId);
    const second = await submittedApplicant(appId);

    const res = await a.inject({
      method: "POST",
      url: "/api/responses/batch/decide",
      headers: asUser(decider),
      // The higher id is ranked first, so it gets the only place.
      payload: { response_ids: [second.responseId, first.responseId], decision: "accepted" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().processed).toBe(1);
    expect((await getResponse(second.responseId)).status).toBe("accepted_internal");
    expect(res.json().skipped).toEqual([
      expect.objectContaining({ id: first.responseId, code: "capacity_full" }),
    ]);

    const again = await a.inject({
      method: "POST",
      url: "/api/responses/batch/decide",
      headers: asUser(decider),
      payload: { response_ids: [second.responseId], decision: "rejected" },
    });
    expect(again.json().skipped[0].code).toBe("response_status_changed");
  });

  it("rejects repeated ids in one batch", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const { responseId } = await toAcceptedSent(appId);
    const res = await a.inject({
      method: "POST",
      url: "/api/responses/batch/resend-decision",
      headers: asUser(decider),
      payload: { response_ids: [responseId, responseId] },
    });
    expect(res.statusCode).toBe(400);
  });
});
