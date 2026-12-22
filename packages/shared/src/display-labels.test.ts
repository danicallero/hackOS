import { describe, expect, it } from "vitest";
import { scheduleTypeMeta } from "./display-labels";
import { errorReasonCopyKey } from "./error-reasons";

const t = (key: string) => key;

describe("scheduleTypeMeta (H59)", () => {
  it("leaves out a type that says nothing", () => {
    expect(scheduleTypeMeta("other", t)).toBeNull();
    expect(scheduleTypeMeta(null, t)).toBeNull();
    expect(scheduleTypeMeta("meal", t)).toBe("typeMeal");
  });
});

describe("errorReasonCopyKey", () => {
  it("finds the copy of an upper-case code", () => {
    expect(errorReasonCopyKey("SESSION_NOT_FRESH")).toBe("apiError_session_not_fresh");
  });
});
