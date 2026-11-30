import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import {
  asUser,
  createRole,
  createUser,
  createUserWithCapabilities,
  useTestApp,
} from "../helpers.js";
import { getResponse, latestConfirmationToken, sampleTemplate } from "./fixtures.js";

/**
 * H11-H15 end to end through the HTTP API and the database, with no fixtures
 * touching application tables: one form with a single place goes from
 * creation to a full waitlist and back to a confirmed ticket. State-by-state
 * rules live in state-machine.test.ts; this proves the transitions compose.
 */

const getApp = useTestApp();

describe("one place, a waitlist and a freed place (H11-H15)", () => {
  it("runs from form creation to a promoted waitlisted applicant holding the ticket", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([
      CAPABILITIES.APPLICATIONS_MANAGE,
      CAPABILITIES.APPLICATIONS_REVIEW,
    ]);
    const decider = await createUserWithCapabilities([
      CAPABILITIES.APPLICATIONS_DECIDE,
      CAPABILITIES.APPLICATIONS_REVIEW,
      CAPABILITIES.STATISTICS_MANAGE,
    ]);
    const call = async (
      userId: number,
      method: "GET" | "POST" | "PATCH",
      url: string,
      payload?: Record<string, unknown>,
    ) => a.inject({ method, url, headers: asUser(userId), payload });

    const created = await call(manager, "POST", "/api/applications", {
      name: "Participant form",
      template: sampleTemplate(),
      capacity: 1,
    });
    expect(created.statusCode).toBe(201);
    const appId = created.json().id as number;
    // The one setup shortcut: granting a role through the API needs a manager
    // outranking it (covered in crud.test.ts); the ticket below needs the grant.
    await pool.query(
      `INSERT INTO application_grants_roles (application_id, role_id) VALUES ($1, $2)`,
      [appId, await createRole([], { name: "Participant", isSeeded: true })],
    );

    const apply = async (userId: number, extra: Record<string, unknown> = {}) => {
      const saved = await a.inject({
        method: "PUT",
        url: `/api/applications/${appId}/response`,
        headers: asUser(userId),
        payload: { responses: { motivation: "I want to build" } },
      });
      expect(saved.statusCode).toBe(200);
      return call(userId, "POST", `/api/applications/${appId}/response/submit`, {
        food_intolerances: [],
        shirt_size: "M",
        ...extra,
      });
    };
    const responseOf = async (userId: number) =>
      Number(
        (
          await pool.query(
            `SELECT id FROM application_responses WHERE user_id = $1 AND application_id = $2`,
            [userId, appId],
          )
        ).rows[0].id,
      );
    const seenByApplicant = async (userId: number) =>
      (await call(userId, "GET", `/api/applications/${appId}/response`)).json().status as string;
    const emailsTo = async (userId: number) =>
      (
        await pool.query(
          `SELECT payload->>'template' AS template FROM notification_outbox
            WHERE user_id = $1 AND channel = 'email' ORDER BY id`,
          [userId],
        )
      ).rows.map((row) => row.template as string);

    // Two applicants apply while places are still open; both wait in review.
    const first = await createUser({ emailVerified: true });
    const second = await createUser({ emailVerified: true });
    const late = await createUser({ emailVerified: true });
    expect((await apply(first)).json().response.status).toBe("review");
    expect((await apply(second)).json().response.status).toBe("review");
    const firstId = await responseOf(first);
    const secondId = await responseOf(second);

    // The only place goes to the first; the second cannot also be accepted.
    expect(
      (await call(decider, "POST", `/api/responses/${firstId}/decide`, { decision: "accepted" }))
        .statusCode,
    ).toBe(200);
    const full = await call(decider, "POST", `/api/responses/${secondId}/decide`, {
      decision: "accepted",
    });
    expect(full.statusCode).toBe(409);
    expect(full.json().error.details.code).toBe("capacity_full");

    // Staff switch the form to a waitlist: a new applicant must acknowledge
    // it, then lands on the waitlist (not an unsent decision) and is told.
    expect(
      (await call(manager, "PATCH", `/api/applications/${appId}`, { waitlist_enabled: true }))
        .statusCode,
    ).toBe(200);
    const refused = await apply(late);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.details.code).toBe("waitlist_required");
    const joined = await apply(late, { waitlist_ack: true });
    expect(joined.statusCode).toBe(200);
    const lateId = await responseOf(late);
    expect((await getResponse(lateId)).status).toBe("waitlist");
    expect(await seenByApplicant(late)).toBe("waitlist");
    expect(await emailsTo(late)).toEqual(["application.waitlisted"]);

    // Staff also put the second applicant on the waitlist: unsent, so the
    // applicant still sees "review" and nothing is emailed until the send.
    expect((await call(decider, "POST", `/api/responses/${secondId}/waitlist`)).statusCode).toBe(
      200,
    );
    expect((await getResponse(secondId)).status).toBe("waitlist_internal");
    expect(await seenByApplicant(second)).toBe("review");
    expect(await emailsTo(second)).toEqual([]);

    const sent = await call(decider, "POST", `/api/applications/${appId}/send-decisions`, {
      include_accepted: true,
      include_waitlisted: true,
    });
    expect(sent.statusCode).toBe(200);
    expect(sent.json().sent).toBe(2);
    expect((await getResponse(firstId)).status).toBe("accepted");
    expect((await getResponse(secondId)).status).toBe("waitlist");
    expect(await emailsTo(second)).toEqual(["application.waitlisted"]);

    // The place holder gives it up; the earliest waitlisted applicant is promoted.
    expect((await call(first, "POST", `/api/me/responses/${firstId}/decline`)).statusCode).toBe(
      200,
    );
    expect(
      (await call(decider, "POST", `/api/responses/${lateId}/decide`, { decision: "accepted" }))
        .statusCode,
    ).toBe(200);
    expect((await call(decider, "POST", `/api/responses/${lateId}/send-decision`)).statusCode).toBe(
      200,
    );
    expect(await emailsTo(late)).toEqual(["application.waitlisted", "application.decision"]);

    // The place is taken again: neither the other waitlisted applicant nor the
    // one who declined can be accepted until it frees up.
    expect(
      (await call(decider, "POST", `/api/responses/${secondId}/decide`, { decision: "accepted" }))
        .statusCode,
    ).toBe(409);
    expect((await call(decider, "POST", `/api/responses/${firstId}/re-accept`)).statusCode).toBe(
      409,
    );

    // The promoted applicant confirms from the emailed link and gets the ticket.
    const confirmed = await a.inject({
      method: "POST",
      url: "/api/applications/confirm",
      headers: asUser(late),
      payload: { token: await latestConfirmationToken(late) },
    });
    expect(confirmed.statusCode).toBe(200);
    expect(confirmed.json().status).toBe("confirmed");
    expect((await getResponse(lateId)).status).toBe("confirmed");
    const tickets = await pool.query(`SELECT count(*)::int AS n FROM tickets WHERE user_id = $1`, [
      late,
    ]);
    expect(tickets.rows[0].n).toBe(1);
    expect(await seenByApplicant(late)).toBe("confirmed");

    // Statistics see every stage the form went through.
    const stats = await call(decider, "POST", "/api/statistics/query", {
      scopes: [`application:${appId}`],
      panel_keys: ["overview"],
      participant_filter: "submitted",
    });
    expect(stats.json().counts_by_status).toEqual({ confirmed: 1, declined: 1, waitlist: 1 });
  });
});
