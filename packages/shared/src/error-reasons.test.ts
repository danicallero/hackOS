import { expect, it } from "vitest";
import commonEn from "../locales/en/common.json" with { type: "json" };
import { apiErrorCopyKey, errorDetailsValues } from "./error-reasons.js";

it.each([
  [409, "capacity_full", "apiError_capacity_full"],
  [401, null, "apiErrorSessionExpired"],
  [403, "a_reason_without_copy", "apiErrorForbidden"],
  [429, null, "apiErrorRateLimited"],
  [503, null, "apiErrorServer"],
  [409, "a_reason_without_copy", null],
])("answers %i with reason %j as %j (#1013)", (status, reason, expected) => {
  expect(apiErrorCopyKey(status, reason, commonEn)).toBe(expected);
});

it("passes on every value that the copy of a reason names", () => {
  const named = Object.entries(commonEn)
    .filter(([key]) => key.startsWith("apiError_"))
    .flatMap(([, copy]) => [...copy.matchAll(/\{(\w+)\}/g)].map(([, name]) => name as string));
  expect(JSON.stringify(commonEn)).not.toContain("{{");
  const details = Object.fromEntries(named.map((name) => [name, 1]));
  expect(Object.keys(errorDetailsValues(details)).sort()).toEqual([...new Set(named)].sort());
});
