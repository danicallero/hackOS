import { afterAll, describe, expect, it } from "vitest";
import type { App } from "../src/app.js";
import { emailVerificationForRoute } from "../src/lib/route-policy.js";
import { buildTestApp } from "./helpers.js";

let app: App | undefined;

afterAll(async () => {
  await app?.close();
});

describe("final route-policy ledger", () => {
  it("has the exact allowlists and sole Better Auth exemption", async () => {
    app = await buildTestApp();
    const rows = app.routePolicyLedger.filter((row) => row.method !== "HEAD");
    const routesOfKind = (kind: "public" | "token") =>
      rows
        .filter((row) => row.policy.kind === kind)
        .map((row) => `${row.method} ${row.url}`)
        .sort();
    expect(app.routePolicyExemptions).toEqual([
      { url: "/api/auth/*", exemption: "better-auth-generated" },
    ]);
    expect(routesOfKind("public")).toEqual([
      "GET /api/announcements/public",
      "GET /api/content/stream",
      "GET /api/public/activities",
      "GET /api/public/applications",
      "GET /api/public/applications/:id",
      "GET /api/public/certificates/:code",
      "GET /api/public/certificates/:code/pdf",
      "GET /api/public/certificates/by-hash/:sha256",
      "GET /api/public/challenges",
      "GET /api/public/challenges/:id/winners",
      "GET /api/public/degrees",
      "GET /api/public/event",
      "GET /api/public/food-intolerances",
      "GET /api/public/maintenance",
      "GET /api/public/projects",
      "GET /api/public/projects/:id",
      "GET /api/public/projects/:id/files",
      "GET /api/public/projects/:id/members/:userId/photo",
      "GET /api/public/sponsors",
      "GET /api/public/universities",
      "GET /api/tv/config",
      "GET /api/tv/connections",
      "GET /api/tv/github",
      "GET /api/tv/mode",
      "GET /api/tv/pulse",
      "GET /api/tv/rooms",
      "GET /api/tv/stream",
      "GET /api/wallet/artwork/:id/:scale.png",
      "GET /api/wallet/artwork/default/:slot/:scale.png",
      "GET /healthz",
      "GET /metrics",
      "GET /readyz",
      "POST /api/telemetry/refetch-storm",
    ]);
    expect(routesOfKind("token")).toEqual([
      "DELETE /api/wallet/apple/v1/devices/:deviceLibraryIdentifier/registrations/:passTypeIdentifier/:serialNumber",
      "GET /api/invites/lookup",
      "GET /api/public/campaign-images/:token",
      "GET /api/unsubscribe/:token",
      "GET /api/unverified-account-removal",
      "GET /api/wallet/apple/v1/devices/:deviceLibraryIdentifier/registrations/:passTypeIdentifier",
      "GET /api/wallet/apple/v1/passes/:passTypeIdentifier/:serialNumber",
      "GET /api/wallet/scoped/apple/:purpose.pkpass",
      "GET /api/wallet/scoped/google/:purpose",
      "POST /api/applications/decline",
      "POST /api/applications/duplicate-merges/decide",
      "POST /api/applications/duplicate-merges/lookup",
      "POST /api/auth/resend-verification",
      "POST /api/campaigns/channels/webhook",
      "POST /api/campaigns/email-events",
      "POST /api/discord/interactions",
      "POST /api/github/webhook",
      "POST /api/invites/accept",
      "POST /api/unsubscribe",
      "POST /api/unsubscribe/:token",
      "POST /api/unsubscribe/undo",
      "POST /api/unverified-account-removal",
      "POST /api/wallet/apple/v1/devices/:deviceLibraryIdentifier/registrations/:passTypeIdentifier/:serialNumber",
      "POST /api/wallet/apple/v1/log",
    ]);

    const verificationRequired = rows
      .filter((row) => emailVerificationForRoute(row.method, row.policy) === "caller")
      .map((row) => `${row.method} ${row.url}`);
    expect(verificationRequired).toContain("POST /api/applications/:id/response/submit");
    expect(verificationRequired).toContain("POST /api/me/responses/:responseId/confirm");
    expect(verificationRequired).toContain("POST /api/queue/rooms/:roomId/call-next");
    expect(verificationRequired).toContain("POST /api/accreditation/check-in");
    expect(verificationRequired).not.toContain("PUT /api/applications/:id/response");
    expect(verificationRequired).toContain("POST /api/applications/confirm");

    expect(
      rows.find((row) => row.method === "POST" && row.url === "/api/applications/confirm")?.policy,
    ).toMatchObject({ kind: "authenticated", emailVerification: "caller" });
    expect(
      rows.find((row) => row.method === "POST" && row.url === "/api/applications/decline")?.policy,
    ).toMatchObject({ emailVerification: "target" });
    expect(
      rows.find((row) => row.method === "POST" && row.url === "/api/me/removal-pin")?.policy,
    ).toMatchObject({ kind: "authenticated", emailVerification: "none" });
  });
});
