import { describe, expect, it } from "vitest";
import { applicationFunnel } from "./funnel";

describe("applicationFunnel (H27)", () => {
  it("splits review, waitlist and decided buckets and separates waitlist exits", () => {
    const f = applicationFunnel({
      application: { capacity: 300 },
      draft_count: 109,
      overview: { left_waitlist: 3 },
      counts_by_status: {
        review: 61,
        waitlist: 12,
        accepted_internal: 56,
        accepted: 5,
        confirmed: 294,
        declined: 4,
        expired: 6,
        rejected_internal: 1,
        rejected: 3,
      },
    });
    expect(f.total).toBe(442);
    expect(f.inReview).toBe(61);
    expect(f.waitlist).toBe(12);
    expect(f.acceptedTotal).toBe(355);
    expect(f.rejectedTotal).toBe(4);
    expect(f.drafts).toBe(109);
    expect(f.declined).toBe(1);
    expect(f.leftWaitlist).toBe(3);
  });

  it("counts unsent waitlist decisions in the waitlist bucket and the total", () => {
    const f = applicationFunnel({
      counts_by_status: { review: 2, waitlist: 3, waitlist_internal: 4 },
    });
    expect(f.waitlist).toBe(7);
    expect(f.total).toBe(9);
  });

  it("has no capacity when the scope has none", () => {
    expect(applicationFunnel({ counts_by_status: { confirmed: 2 } }).capacity).toBeNull();
  });
});
