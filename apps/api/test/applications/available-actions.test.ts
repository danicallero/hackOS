import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { createApplication, createResponse } from "./fixtures.js";

/** H13: staff only see the next actions their response's status allows. */

const getApp = useTestApp();

const EXPECTED: Record<string, string[]> = {
  review: ["staff-notes", "my-review", "decide", "waitlist"],
  waitlist: ["staff-notes", "decide", "revert-decision"],
  waitlist_internal: ["staff-notes", "decide", "revert-decision", "send-decision"],
  accepted_internal: ["staff-notes", "decide", "revert-decision", "send-decision", "waitlist"],
  rejected_internal: ["staff-notes", "decide", "revert-decision", "send-decision", "waitlist"],
  accepted: [
    "staff-notes",
    "resend-decision",
    "revert-decision",
    "confirm-link",
    "decline-override",
  ],
  rejected: ["staff-notes", "re-accept", "resend-decision", "revert-decision"],
  confirmed: ["staff-notes", "decline-override"],
  declined: ["staff-notes", "re-accept"],
  expired: ["staff-notes", "re-accept"],
  draft: ["staff-notes"],
};

describe("response detail available actions", () => {
  it.each(Object.entries(EXPECTED))("offers the %s actions", async (status, actions) => {
    const app = await getApp();
    const staff = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_REVIEW]);
    const applicant = await createUser({ emailVerified: true });
    const applicationId = await createApplication();
    const responseId = await createResponse(applicant, applicationId, { status });
    const res = await app.inject({
      method: "GET",
      url: `/api/responses/${responseId}`,
      headers: asUser(staff),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().available_actions).toEqual(actions);
  });
});
