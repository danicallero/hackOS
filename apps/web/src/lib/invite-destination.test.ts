import { describe, expect, it } from "vitest";
import { destinationForKind } from "./invite-destination";

describe("destinationForKind (H9/H10 invitation onboarding branch)", () => {
  it("routes a late participant to my applications (the closed form)", () => {
    expect(destinationForKind("participant")).toBe("/my-applications");
  });

  it("routes a sponsor representative to their company in the portal", () => {
    expect(destinationForKind("sponsor")).toBe("/sponsor-logistics?tab=company");
  });

  it("routes staff to the event schedule", () => {
    expect(destinationForKind("staff")).toBe("/event");
  });
});
