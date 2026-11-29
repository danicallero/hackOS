import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { createApplication, expireConfirmationWindow, getResponse } from "./fixtures.js";

/**
 * H11-H15 state machine. Every staff/applicant action is tried from every
 * response status: legal sources must land on the documented target, every
 * other source must be a 409 that changes nothing (no status change, no audit
 * row, no notification). Each source status is reached through the real
 * transitions, so a broken edge also breaks the setup instead of hiding.
 */

const STATUSES = [
  "draft",
  "review",
  "waitlist_internal",
  "waitlist",
  "accepted_internal",
  "rejected_internal",
  "accepted",
  "rejected",
  "confirmed",
  "declined",
  "expired",
] as const;
type Status = (typeof STATUSES)[number];

const getApp = useTestApp();
let decider: number;
let appId: number;

beforeEach(async () => {
  decider = await createUserWithCapabilities([
    CAPABILITIES.APPLICATIONS_DECIDE,
    CAPABILITIES.APPLICATIONS_REVIEW,
  ]);
  appId = await createApplication();
});

async function staff(url: string, payload?: Record<string, unknown>) {
  const a = await getApp();
  return a.inject({ method: "POST", url, headers: asUser(decider), payload });
}

async function owner(userId: number, url: string, payload?: Record<string, unknown>) {
  const a = await getApp();
  return a.inject({ method: "POST", url, headers: asUser(userId), payload });
}

/** A fresh applicant whose response is driven to `status` through real transitions. */
async function applicantAt(status: Status): Promise<{ userId: number; responseId: number }> {
  const a = await getApp();
  const userId = await createUser({ emailVerified: true });
  await a.inject({
    method: "PUT",
    url: `/api/applications/${appId}/response`,
    headers: asUser(userId),
    payload: { responses: { motivation: "yes" } },
  });
  const { rows } = await pool.query(
    `SELECT id FROM application_responses WHERE user_id = $1 AND application_id = $2`,
    [userId, appId],
  );
  const responseId = rows[0].id as number;
  const step = async (res: Promise<{ statusCode: number }>) =>
    expect((await res).statusCode, `reaching ${status}`).toBe(200);

  if (status !== "draft") {
    await step(
      owner(userId, `/api/applications/${appId}/response/submit`, {
        food_intolerances: [],
        shirt_size: "M",
      }),
    );
  }
  const decide = (decision: string) =>
    step(staff(`/api/responses/${responseId}/decide`, { decision }));
  const send = () => step(staff(`/api/responses/${responseId}/send-decision`));

  switch (status) {
    case "waitlist_internal":
    case "waitlist":
      await step(staff(`/api/responses/${responseId}/waitlist`));
      if (status === "waitlist") await send();
      break;
    case "accepted_internal":
    case "accepted":
    case "confirmed":
    case "declined":
    case "expired":
      await decide("accepted");
      if (status === "accepted_internal") break;
      await send();
      if (status === "confirmed") {
        await step(owner(userId, `/api/me/responses/${responseId}/confirm`));
      } else if (status === "declined") {
        await step(owner(userId, `/api/me/responses/${responseId}/decline`));
      } else if (status === "expired") {
        await expireConfirmationWindow(responseId);
        const { expireDueConfirmations } = await import(
          "../../src/modules/applications/service.js"
        );
        expect((await expireDueConfirmations()).expired).toBe(1);
      }
      break;
    case "rejected_internal":
    case "rejected":
      await decide("rejected");
      if (status === "rejected") await send();
      break;
    default:
      break;
  }
  expect((await getResponse(responseId)).status, "setup reached the source status").toBe(status);
  return { userId, responseId };
}

async function sideEffects(userId: number, responseId: number) {
  const { rows: audit } = await pool.query(
    `SELECT count(*)::int AS n FROM audit_log
      WHERE entity_type = 'application_response' AND entity_id = $1`,
    [String(responseId)],
  );
  const { rows: outbox } = await pool.query(
    `SELECT count(*)::int AS n FROM notification_outbox WHERE user_id = $1`,
    [userId],
  );
  return { audit: audit[0].n as number, outbox: outbox[0].n as number };
}

interface Action {
  name: string;
  /** Source status → resulting status. Every status not listed must be refused with a 409. */
  allowed: Partial<Record<Status, Status>>;
  call: (ctx: { userId: number; responseId: number }) => Promise<{ statusCode: number }>;
}

const ACTIONS: Action[] = [
  {
    name: "decide accepted",
    allowed: {
      review: "accepted_internal",
      waitlist: "accepted_internal",
      waitlist_internal: "accepted_internal",
    },
    call: ({ responseId }) =>
      staff(`/api/responses/${responseId}/decide`, { decision: "accepted" }),
  },
  {
    name: "decide rejected",
    allowed: {
      review: "rejected_internal",
      waitlist: "rejected_internal",
      waitlist_internal: "rejected_internal",
    },
    call: ({ responseId }) =>
      staff(`/api/responses/${responseId}/decide`, { decision: "rejected" }),
  },
  {
    name: "move to waitlist",
    allowed: {
      review: "waitlist_internal",
      accepted_internal: "waitlist_internal",
      rejected_internal: "waitlist_internal",
    },
    call: ({ responseId }) => staff(`/api/responses/${responseId}/waitlist`),
  },
  {
    name: "send decision",
    allowed: {
      accepted_internal: "accepted",
      rejected_internal: "rejected",
      waitlist_internal: "waitlist",
    },
    call: ({ responseId }) => staff(`/api/responses/${responseId}/send-decision`),
  },
  {
    name: "revert to review",
    allowed: {
      waitlist_internal: "review",
      waitlist: "review",
      accepted_internal: "review",
      rejected_internal: "review",
      accepted: "review",
      rejected: "review",
    },
    call: ({ responseId }) =>
      staff(`/api/responses/${responseId}/revert-decision`, { decision: "review" }),
  },
  {
    name: "flip an unsent or sent decision to an unsent acceptance",
    allowed: {
      accepted_internal: "accepted_internal",
      rejected_internal: "accepted_internal",
      accepted: "accepted_internal",
      rejected: "accepted_internal",
    },
    call: ({ responseId }) =>
      staff(`/api/responses/${responseId}/revert-decision`, { decision: "accepted" }),
  },
  {
    name: "resend decision",
    allowed: { accepted: "accepted", rejected: "rejected", expired: "accepted" },
    call: ({ responseId }) => staff(`/api/responses/${responseId}/resend-decision`),
  },
  {
    name: "re-accept",
    allowed: { declined: "accepted", rejected: "accepted", expired: "accepted" },
    call: ({ responseId }) => staff(`/api/responses/${responseId}/re-accept`),
  },
  {
    name: "revoke spot",
    allowed: { accepted: "rejected", confirmed: "rejected" },
    call: ({ responseId }) => staff(`/api/responses/${responseId}/revoke-spot`),
  },
  {
    name: "applicant confirms",
    allowed: { accepted: "confirmed", confirmed: "confirmed" },
    call: ({ userId, responseId }) => owner(userId, `/api/me/responses/${responseId}/confirm`),
  },
  {
    name: "applicant declines",
    allowed: { accepted: "declined", confirmed: "declined", declined: "declined" },
    call: ({ userId, responseId }) => owner(userId, `/api/me/responses/${responseId}/decline`),
  },
  {
    name: "applicant leaves the waitlist",
    allowed: { waitlist: "declined" },
    call: ({ userId }) => owner(userId, `/api/applications/${appId}/response/withdraw`),
  },
];

describe("application response state machine (H11-H15)", () => {
  for (const action of ACTIONS) {
    it(`${action.name}: only ${Object.keys(action.allowed).join(", ")} can take it`, async () => {
      for (const from of STATUSES) {
        const ctx = await applicantAt(from);
        const before = await sideEffects(ctx.userId, ctx.responseId);
        const res = await action.call(ctx);
        const target = action.allowed[from];
        const label = `${action.name} from ${from}`;

        if (target) {
          expect(res.statusCode, label).toBe(200);
          expect((await getResponse(ctx.responseId)).status, label).toBe(target);
        } else {
          expect(res.statusCode, label).toBe(409);
          expect((await getResponse(ctx.responseId)).status, `${label} keeps its status`).toBe(
            from,
          );
          expect(
            await sideEffects(ctx.userId, ctx.responseId),
            `${label} has no side effects`,
          ).toEqual(before);
        }
      }
    }, 60_000);
  }
});
