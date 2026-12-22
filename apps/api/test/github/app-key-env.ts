import { generateKeyPairSync } from "node:crypto";

/** Installation tokens need a signable App key. */
process.env.GITHUB_APP_PRIVATE_KEY_PEM = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
}).privateKey;
