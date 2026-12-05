import { generateKeyPairSync } from "node:crypto";

/** A signable App key, for suites that exercise installation tokens. */
process.env.GITHUB_APP_PRIVATE_KEY_PEM = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
}).privateKey;
