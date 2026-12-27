import { describe, expect, it } from "vitest";
import { type ApplicationForm, windowState } from "./applications";

const now = new Date("2026-11-29T12:00:00Z");
const t = (key: string) => key;
const form = (overrides: Partial<ApplicationForm>) =>
  ({ open_at: null, close_at: null, waitlist_enabled: false, ...overrides }) as ApplicationForm;

describe("windowState (H11)", () => {
  it("reads open until the window closes", () => {
    expect(windowState(form({}), t, now)).toEqual({
      label: "windowOpen",
      tone: "success",
      exception: false,
    });
  });

  it("reads as a waitlist while the form is open in waitlist mode", () => {
    expect(windowState(form({ waitlist_enabled: true }), t, now)).toEqual({
      label: "windowWaitlist",
      tone: "info",
      exception: true,
    });
  });

  it("never lets the waitlist reopen a closed or not yet open form", () => {
    expect(
      windowState(form({ waitlist_enabled: true, close_at: "2026-11-01T00:00:00Z" }), t, now).label,
    ).toBe("windowClosed");
    expect(
      windowState(form({ waitlist_enabled: true, open_at: "2026-12-01T00:00:00Z" }), t, now).label,
    ).toBe("dataStatusScheduled");
  });
});
