import { createHmac } from "node:crypto";
import { config } from "../../config.js";

/** H54/F07: retired credentials are stored only as a keyed digest, never raw. */
export function scannerCredentialDigest(kind: "badge" | "ticket", value: string): string {
  return createHmac("sha256", config.BETTER_AUTH_SECRET)
    .update(`hackos:scanner-credential:v1:${kind}:${value}`)
    .digest("hex");
}
