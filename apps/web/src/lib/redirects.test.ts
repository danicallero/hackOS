import { describe, expect, it } from "vitest";
import { PUBLISHED_URL_REDIRECTS } from "./redirects";

describe("published URL redirects", () => {
  it("never loops or repeats a source", () => {
    const sources = PUBLISHED_URL_REDIRECTS.map((r) => r.source);
    expect(new Set(sources).size).toBe(sources.length);
    for (const { destination } of PUBLISHED_URL_REDIRECTS)
      expect(sources).not.toContain(destination.split("?")[0]);
  });

  it("keeps the wallet and reviews deep links reachable", () => {
    const to = (source: string) => PUBLISHED_URL_REDIRECTS.find((r) => r.source === source);
    expect(to("/wallet")?.destination).toBe("/settings/profile?tab=wallet");
    expect(to("/queue/reviews")?.destination).toBe("/projects");
    expect(to("/projects/form")?.destination).toBe("/projects/settings?tab=form");
  });

  it("is local and temporary, so moving a view later stays possible", () => {
    for (const r of PUBLISHED_URL_REDIRECTS) {
      expect(r.destination.startsWith("/")).toBe(true);
      expect(r.permanent).toBe(false);
    }
  });
});
