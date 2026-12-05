import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const compose = readFileSync(
  new URL("../../../deploy/docker-compose.yml", import.meta.url),
  "utf8",
);
const block = (name: string) =>
  new RegExp(`^${name}: &[\\w-]+\\n((?:  .*\\n|\\n)*)`, "m").exec(compose)?.[1] ?? "";

// The API shows applicants the admission decision's sender when they submit, so
// it needs the sender in production. It must never get the SMTP credentials.
describe("deployed mail environment", () => {
  it("gives the API the sender but not the relay credentials", () => {
    const api = block("x-api-env");

    expect(api).toContain("*mail-sender-env");
    expect(api).not.toContain("*mail-env");
    expect(block("x-mail-sender-env")).not.toMatch(/SMTP_/);
  });

  it("passes the four sender variables to the worker as well", () => {
    expect(block("x-worker-env")).toContain("*mail-env");
    for (const name of [
      "MAIL_FROM_ADDRESS",
      "MAIL_FROM_NAME",
      "MAIL_AUTH_FROM_ADDRESS",
      "MAIL_AUTH_FROM_NAME",
    ]) {
      expect(block("x-mail-sender-env")).toContain(`${name}:`);
    }
  });
});
