/**
 * Must be imported after ./env.js and before any app code (config.ts parses env at import).
 * Separate from env.ts so most suites skip the openssl run.
 */
import { execFileSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "hackos-wallet-fixtures-"));
const certPath = join(dir, "cert.pem");
const keyPath = join(dir, "key.pem");

execFileSync("openssl", [
  "req",
  "-x509",
  "-newkey",
  "rsa:2048",
  "-nodes",
  "-keyout",
  keyPath,
  "-out",
  certPath,
  "-days",
  "1",
  "-subj",
  "/CN=hackOS Test",
]);

export const testCertPem = readFileSync(certPath, "utf8");
export const testKeyPem = readFileSync(keyPath, "utf8");

rmSync(dir, { recursive: true, force: true });

process.env.APPLE_PASS_TYPE_IDENTIFIER = "pass.test.hackos";
process.env.APPLE_TEAM_IDENTIFIER = "TESTTEAM";
process.env.APPLE_PASS_CERTIFICATE_PEM = Buffer.from(testCertPem).toString("base64");
process.env.APPLE_PASS_KEY_PEM = Buffer.from(testKeyPem).toString("base64");
// openssl does not check the chain at signing time, so the self-signed cert can stand in for
// WWDR.
process.env.APPLE_WWDR_CERTIFICATE_PEM = Buffer.from(testCertPem).toString("base64");
// Exercises the zod coercion to a number.
process.env.APPLE_PASS_APP_STORE_ID = "1234567890";

const { privateKey: googlePrivateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});
export const testGooglePrivateKeyPem = googlePrivateKey;

process.env.GOOGLE_WALLET_ISSUER_ID = "3388000000022222222";
process.env.GOOGLE_WALLET_EVENT_TICKET_CLASS_ID = "3388000000022222222.hackos_event_ticket";
process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL = "test@hackos-test.iam.gserviceaccount.com";
process.env.GOOGLE_WALLET_PRIVATE_KEY_PEM = Buffer.from(testGooglePrivateKeyPem).toString("base64");
