import { connect } from "node:http2";
import { config } from "../../config.js";

/**
 * H28: Apple ties push authorization to the Pass Type ID certificate, so the pass signing cert
 * is reused over mutual TLS; there is no separate push certificate.
 */

const APNS_HOSTS = {
  production: "https://api.push.apple.com",
  sandbox: "https://api.sandbox.push.apple.com",
} as const;

/** APNs 410: stop tracking the device. */
export class ApplePushUnregisteredError extends Error {}

function decodePem(base64: string): string {
  return Buffer.from(base64, "base64").toString("utf8");
}

/** H28: badge rotation must not depend on Apple Wallet being configured. */
export async function sendApplePush(pushToken: string, passTypeIdentifier: string): Promise<void> {
  if (!config.appleWalletConfigured) {
    console.warn("wallet: skipping APNs push, Apple Wallet is not configured");
    return;
  }

  const cert = `${decodePem(config.APPLE_PASS_CERTIFICATE_PEM!)}\n${decodePem(config.APPLE_WWDR_CERTIFICATE_PEM!)}`;
  const key = decodePem(config.APPLE_PASS_KEY_PEM!);
  const host = APNS_HOSTS[config.APPLE_APNS_ENVIRONMENT];

  const session = connect(host, { cert, key, passphrase: config.APPLE_PASS_KEY_PASSPHRASE });
  try {
    await new Promise<void>((resolve, reject) => {
      session.on("error", reject);
      // PassKit wants "alert" pushes with an empty payload; APNs throttles "background" ones
      // and iOS may drop them.
      const req = session.request({
        ":method": "POST",
        ":path": `/3/device/${pushToken}`,
        "apns-topic": passTypeIdentifier,
        "apns-push-type": "alert",
      });
      // Network and DNS failures surface on the stream, not the session; unhandled they crash
      // the worker instead of letting BullMQ retry.
      req.once("error", reject);
      req.setTimeout(15_000, () => {
        req.destroy(new Error("APNs request timed out"));
      });
      req.setEncoding("utf8");
      let status = 0;
      req.on("response", (headers) => {
        status = Number(headers[":status"]);
      });
      let body = "";
      req.on("data", (chunk: string) => {
        body += chunk;
      });
      req.on("end", () => {
        if (status === 200) return resolve();
        if (status === 410) return reject(new ApplePushUnregisteredError(body));
        reject(new Error(`APNs push failed: ${status} ${body}`));
      });
      req.end(JSON.stringify({}));
    });
  } finally {
    session.close();
  }
}
