import { CAPABILITIES, type Capability } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { allowedViews, PEOPLE_VIEWS, PROGRAMME_VIEWS, resolveView } from "./object-views";

const holding =
  (...held: Capability[]) =>
  (...caps: Capability[]) =>
    caps.some((cap) => held.includes(cap));

describe("object views (object-first IA, H8)", () => {
  it("opens the requested view only when the caller holds one of its capabilities", () => {
    const views = allowedViews(PEOPLE_VIEWS, holding(CAPABILITIES.ACCREDIT_SCAN));
    expect(views.map((view) => view.id)).toEqual(["all", "accreditation"]);
    expect(resolveView(views, "accreditation")?.id).toBe("accreditation");
    expect(resolveView(views, "certificates")?.id).toBe("all");
  });

  it("falls back to the first allowed view, or none", () => {
    const rsvp = allowedViews(PROGRAMME_VIEWS, holding(CAPABILITIES.MEAL_PLANS_EXPORT));
    expect(resolveView(rsvp, null)?.id).toBe("diets");
    expect(resolveView(allowedViews(PROGRAMME_VIEWS, holding()), "rsvp")).toBeUndefined();
  });

  it("gives each view its own address, the first one bare", () => {
    expect(PEOPLE_VIEWS.map((view) => view.href)).toEqual([
      "/users",
      "/users?view=accreditation",
      "/users?view=presence",
      "/users?view=hours",
      "/users?view=certificates",
      "/users?view=helpers",
      "/users?view=invites",
    ]);
  });
});
