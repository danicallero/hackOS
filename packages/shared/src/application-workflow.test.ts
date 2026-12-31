import { describe, expect, it } from "vitest";
import {
  applicantStatusLabelKey,
  applicationDecisions,
  applicationStatusLabelKey,
  visibleApplicationWorkspaces,
} from "./application-workflow.js";

const STATUSES = [
  "review",
  "waitlist",
  "waitlist_internal",
  "accepted_internal",
  "rejected_internal",
  "accepted",
  "rejected",
  "confirmed",
  "declined",
  "expired",
];

describe("which lists of a form each permission opens (H57)", () => {
  it.each([
    [{ review: true, decide: false }, ["review", "waitlist", "outbox", "sent"]],
    [{ review: false, decide: true }, ["outbox", "sent"]],
    [{ review: false, decide: false }, []],
  ])("%o", (can, expected) => {
    expect(visibleApplicationWorkspaces(can)).toEqual(expected);
  });
});

describe("what staff can do from each state (H14, H15)", () => {
  it("tells the applicant only about a decision not sent yet", () => {
    const sendable = STATUSES.filter((status) =>
      applicationDecisions(status, { override: true }).includes("send"),
    );
    expect(sendable).toEqual(["waitlist_internal", "accepted_internal", "rejected_internal"]);
  });

  it("revokes a place only from someone who has one", () => {
    const revocable = STATUSES.filter((status) =>
      applicationDecisions(status, { override: false }).includes("revoke"),
    );
    expect(revocable).toEqual(["accepted", "confirmed"]);
  });

  it("lets a place be given up for its owner also after it is confirmed", () => {
    const declinable = STATUSES.filter((status) =>
      applicationDecisions(status, { override: true }).includes("declineOverride"),
    );
    expect(declinable).toEqual(["accepted", "confirmed"]);
  });

  it("keeps answering for the applicant to its own permission", () => {
    expect(applicationDecisions("accepted", { override: true })).toEqual(
      expect.arrayContaining(["confirmOverride", "declineOverride"]),
    );
    const without = applicationDecisions("accepted", { override: false });
    expect(without).not.toContain("confirmOverride");
    expect(without).not.toContain("declineOverride");
  });

  it("has nothing to decide on a draft", () => {
    expect(applicationDecisions("draft", { override: true })).toEqual([]);
  });
});

describe("how a state is called (H12, H14)", () => {
  it("names an unsent decision apart from a sent one for staff", () => {
    expect(applicationStatusLabelKey("rejected_internal")).toBe("rejectedInternalOnly");
    expect(applicationStatusLabelKey("rejected_internal", true)).toBe("rejectedForResubmission");
    expect(applicationStatusLabelKey("rejected", true)).toBe("rejectionSent");
  });

  it("never lets an applicant read a decision they were not sent", () => {
    expect(applicantStatusLabelKey("accepted_internal")).toBe("unknownStatus");
    expect(applicantStatusLabelKey("rejected")).toBe("statusNotSelected");
  });
});
