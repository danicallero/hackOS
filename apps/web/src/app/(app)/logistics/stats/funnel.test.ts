import { describe, expect, it } from "vitest";
import { applicationFunnel } from "./funnel";

describe("applicationFunnel (H27)", () => {
  it("splits review, waitlist and decided buckets and derives free places", () => {
    const f = applicationFunnel({
      application: { capacity: 300 },
      draft_count: 109,
      counts_by_status: {
        review: 61,
        waitlist: 12,
        accepted_internal: 56,
        accepted: 5,
        confirmed: 294,
        declined: 1,
        expired: 6,
        rejected_internal: 1,
        rejected: 3,
      },
    });
    expect(f.total).toBe(439);
    expect(f.inReview).toBe(61);
    expect(f.waitlist).toBe(12);
    expect(f.acceptedTotal).toBe(355);
    expect(f.rejectedTotal).toBe(4);
    expect(f.freePlaces).toBe(-55);
    expect(f.drafts).toBe(109);
  });

  it("has no free-place figure without a capacity", () => {
    expect(applicationFunnel({ counts_by_status: { confirmed: 2 } }).freePlaces).toBeNull();
  });
});
