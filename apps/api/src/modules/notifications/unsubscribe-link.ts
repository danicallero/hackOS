import { createHmac, timingSafeEqual } from "node:crypto";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { withoutTrailingSlashes } from "@hackos/shared/url";
import { config } from "../../config.js";
import { NotFoundError } from "../../runtime/errors.js";

/**
 * H51, #1420: `<account id>.<signature>`. Its key is derived for this purpose alone, so no other
 * token passes as one. It never expires: the link in an old email must keep working.
 */
function signature(accountId: string): Buffer {
  const key = createHmac("sha256", config.BETTER_AUTH_SECRET)
    .update("hackos:promotional-unsubscribe:v1")
    .digest();
  return createHmac("sha256", key).update(accountId).digest();
}

export function signUnsubscribeToken(userId: number): string {
  return `${userId}.${signature(String(userId)).toString("base64url")}`;
}

/** Fails the same way for any token hackOS did not sign, and says nothing about the account. */
export function readUnsubscribeToken(token: string): number {
  const [accountId = "", mac = ""] = token.split(".", 2);
  const actual = Buffer.from(mac, "base64url");
  const expected = signature(accountId);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    throw new NotFoundError("This unsubscribe link is not valid", {
      code: ERROR_REASONS.UNSUBSCRIBE_LINK_INVALID,
    });
  }
  return Number(accountId);
}

/** The token travels in the fragment, so link scanners and request logs never receive it. */
export function unsubscribePageUrl(token: string): string {
  return `${withoutTrailingSlashes(config.WEB_URL)}/unsubscribe#token=${encodeURIComponent(token)}`;
}

/** RFC 8058. Only for promotional email: account and event email never carries these headers. */
export function promotionalMailHeaders(userId: number): Record<string, string> {
  const url = `${withoutTrailingSlashes(config.BETTER_AUTH_URL)}/api/unsubscribe/${signUnsubscribeToken(userId)}`;
  return {
    "List-Unsubscribe": `<${url}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}
