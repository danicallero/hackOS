import { createHmac, timingSafeEqual } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";
import { SocialProviderError } from "./provider.js";

const TOLERANCE_SECONDS = 300;
const BASE64_SECRET = /^whsec_[A-Za-z0-9+/]+={0,2}$/;

/** Zernio signs with the bytes behind `whsec_`, or with the text of a secret set by hand. */
function signingKey(secret: string): Buffer {
  return BASE64_SECRET.test(secret)
    ? Buffer.from(secret.slice("whsec_".length), "base64")
    : Buffer.from(secret, "utf8");
}

function matches(signature: string, expected: Buffer): boolean {
  if (!signature.startsWith("v1,")) return false;
  const received = Buffer.from(signature.slice("v1,".length), "base64");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

/**
 * https://www.standardwebhooks.com: checks the bytes as received and returns the delivery's id.
 * An old delivery is refused so a captured one cannot be sent again later.
 */
export function verifyStandardWebhook(
  rawBody: Buffer,
  headers: IncomingHttpHeaders,
  secret: string,
): string {
  const id = headers["webhook-id"];
  const timestamp = headers["webhook-timestamp"];
  const signatures = headers["webhook-signature"];
  if (typeof id !== "string" || typeof timestamp !== "string" || typeof signatures !== "string") {
    throw new SocialProviderError("webhook_rejected");
  }
  const expected = createHmac("sha256", signingKey(secret))
    .update(`${id}.${timestamp}.`)
    .update(rawBody)
    .digest();
  const signed = signatures.split(" ").some((signature) => matches(signature, expected));
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!signed || !/^\d+$/.test(timestamp) || age > TOLERANCE_SECONDS) {
    throw new SocialProviderError("webhook_rejected");
  }
  return id;
}
