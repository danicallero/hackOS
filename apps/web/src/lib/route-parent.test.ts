import { describe, expect, it } from "vitest";
import { routeParent } from "./route-parent";

const destinations = [{ href: "/queue" }, { href: "/logistics" }, { href: "/logistics/stats" }];

describe("routeParent (H55)", () => {
  it("picks the deepest destination above the route", () => {
    expect(routeParent("/logistics/stats/meal/3", destinations)?.href).toBe("/logistics/stats");
    expect(routeParent("/queue/queues/9", destinations)?.href).toBe("/queue");
  });

  it("never offers the route itself or a path that only shares a prefix", () => {
    expect(routeParent("/queue", destinations)).toBeNull();
    expect(routeParent("/queue-groups/1", destinations)).toBeNull();
  });
});
