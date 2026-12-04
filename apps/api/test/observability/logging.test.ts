import { describe, expect, it } from "vitest";

// #539: captured errors carry no participant data or tokens.
describe("log redaction", () => {
  it("drops pg row values and masks emails", async () => {
    const { serializeError } = await import("../../src/lib/logging.js");
    const error = Object.assign(new Error("no route to ada@example.test"), {
      code: "23505",
      constraint: "users_email_key",
      detail: "Key (email)=(ada@example.test) already exists.",
      parameters: ["ada@example.test"],
      cause: new Error("bounce for ada@example.test"),
    });

    const safe = serializeError(error);

    expect(safe).toMatchObject({ code: "23505", constraint: "users_email_key" });
    expect(JSON.stringify(safe)).not.toContain("ada@example.test");
    expect(safe).not.toHaveProperty("detail");
    expect(safe).not.toHaveProperty("parameters");
  });

  it("keeps parameter names but not their values or token path segments", async () => {
    const { redactUrl } = await import("../../src/lib/logging.js");

    expect(redactUrl("/api/auth/verify-email?token=abc&callbackURL=x")).toBe(
      "/api/auth/verify-email?token=[redacted]&callbackURL=[redacted]",
    );
    expect(redactUrl("/api/auth/reset-password/s3cret")).toBe(
      "/api/auth/reset-password/[redacted]",
    );
    expect(redactUrl("/api/public/event")).toBe("/api/public/event");
  });

  it("stamps service, environment and release on every line", async () => {
    const { loggerOptions } = await import("../../src/lib/logging.js");

    expect(loggerOptions("worker").base).toEqual({
      service: "worker",
      environment: "development",
      release: expect.any(String),
    });
  });
});
