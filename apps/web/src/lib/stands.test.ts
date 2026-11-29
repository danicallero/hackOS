import { describe, expect, it } from "vitest";
import { ApiError } from "./api";
import { displayCode, normalizeUid, standQrSvgPath, standTagInUseKey, UID_PATTERN } from "./stands";

// #935: company stand tags.
describe("normalizeUid", () => {
  it("strips separators and uppercases to the badge encoding", () => {
    const uid = normalizeUid("04:a2-26 1b:3c:5d:80");
    expect(uid).toBe("04A2261B3C5D80");
    expect(UID_PATTERN.test(uid)).toBe(true);
  });

  it("leaves a wrong-length UID failing the pattern", () => {
    expect(UID_PATTERN.test(normalizeUid("04:A2:26"))).toBe(false);
  });
});

describe("displayCode", () => {
  it("shortens QR tokens to their last four characters", () => {
    expect(displayCode({ kind: "qr", code: "STAND-ABCDEFGHT3W" })).toBe("STAND-…HT3W");
  });

  it("keeps NFC serials whole", () => {
    expect(displayCode({ kind: "nfc", code: "04A2261B3C5D80" })).toBe("04A2261B3C5D80");
  });
});

describe("standQrSvgPath", () => {
  it("addresses the labeled SVG of one tag", () => {
    expect(standQrSvgPath(3, 9)).toBe("/api/enterprises/3/stand-tags/9/qr.svg");
  });
});

describe("standTagInUseKey", () => {
  it.each([
    ["badge", "standTagInUseBadge"],
    ["ticket", "standTagInUseBadge"],
    ["stand", "standTagInUseStand"],
    ["something-else", "standTagInUse"],
  ])("maps a 409 used by %s to %s", (usedBy, key) => {
    expect(standTagInUseKey(new ApiError(409, "conflict", "x", { usedBy }))).toBe(key);
  });

  it("falls back to the generic message when the 409 names nobody", () => {
    expect(standTagInUseKey(new ApiError(409, "conflict", "x"))).toBe("standTagInUse");
  });

  it("ignores non-409 and non-API errors", () => {
    expect(standTagInUseKey(new ApiError(500, "boom", "x"))).toBeNull();
    expect(standTagInUseKey(new Error("x"))).toBeNull();
  });
});
