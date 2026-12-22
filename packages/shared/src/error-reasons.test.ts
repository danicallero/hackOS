import { expect, it } from "vitest";
import commonEn from "../locales/en/common.json" with { type: "json" };
import { apiErrorCopyKey } from "./error-reasons.js";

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
