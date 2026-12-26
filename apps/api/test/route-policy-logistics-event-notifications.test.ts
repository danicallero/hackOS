import "./logistics/env.js";
import Fastify from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { registerRoutePolicyInfrastructure } from "../src/lib/route-policy.js";
import { registerEventRoutes } from "../src/modules/event/routes.js";
import { registerIntoleranceRoutes } from "../src/modules/logistics/intolerances.js";
import { registerLogisticsRoutes } from "../src/modules/logistics/routes.js";
import { registerUniversityRoutes } from "../src/modules/logistics/universities.js";
import { registerAnnouncementRoutes } from "../src/modules/notifications/routes/announcements.js";
import { registerAuditRoutes } from "../src/modules/notifications/routes/audit.js";
import { registerInboxRoutes } from "../src/modules/notifications/routes/inbox.js";
import { registerPreferenceRoutes } from "../src/modules/notifications/routes/preferences.js";
import { registerPushTokenRoutes } from "../src/modules/notifications/routes/push-tokens.js";
import { registerMealPlanRoutes } from "../src/modules/rsvps/meal-plan.routes.js";

describe("logistics, event and notifications route policy ledger", () => {
  const apps: ReturnType<typeof Fastify>[] = [];

  afterEach(async () => {
    await Promise.all(apps.splice(0).map((app) => app.close()));
  });

  it("requires explicit metadata for every owned route and records their access classes", () => {
    const app = Fastify();
    apps.push(app);
    registerRoutePolicyInfrastructure(app);

    registerLogisticsRoutes(app);
    registerMealPlanRoutes(app);
    registerIntoleranceRoutes(app);
    registerUniversityRoutes(app);
    registerEventRoutes(app);
    registerAnnouncementRoutes(app);
    registerAuditRoutes(app);
    registerInboxRoutes(app);
    registerPreferenceRoutes(app);
    registerPushTokenRoutes(app);

    // #933, H50/H51/H52: Fastify adds a HEAD route per GET; the explicit declarations are the
    // reviewable policy delta.
    const declared = app.routePolicyLedger.filter((row) => row.method !== "HEAD");
    expect(declared).toHaveLength(101);
    const expected = [
      [
        "POST",
        "/api/me/notifications/:id/unread",
        { kind: "authenticated", emailVerification: "none", edition: "global" },
      ],
      [
        "GET",
        "/api/announcements/targeting-options",
        { kind: "capability", capability: "announcements:manage" },
      ],
      [
        "GET",
        "/api/logistics/people",
        {
          kind: "capability",
          anyOf: [
            "accredit:scan",
            "presence:scan",
            "activity:scan",
            "logistics:stats",
            "schedule:manage",
          ],
        },
      ],
      [
        "GET",
        "/api/presence/hours/export.csv",
        { kind: "capability", capability: "logistics:stats" },
      ],
      [
        "GET",
        "/api/presence/hours/:userId/export.csv",
        { kind: "capability", capability: "logistics:stats" },
      ],
      ["GET", "/api/audit/actions", { kind: "capability", capability: "audit:read" }],
      ["GET", "/api/audit/:id", { kind: "capability", capability: "audit:read" }],
      [
        "GET",
        "/api/announcements/recipient-candidates",
        { kind: "capability", capability: "announcements:manage" },
      ],
      [
        "GET",
        "/api/announcements/translate-availability",
        { kind: "capability", capability: "announcements:manage" },
      ],
      [
        "POST",
        "/api/announcements/translate",
        {
          kind: "capability",
          capability: "announcements:manage",
          emailVerification: "none",
        },
      ],
      [
        "GET",
        "/api/schedule/audience-roles",
        { kind: "capability", anyOf: ["schedule:read", "schedule:manage"] },
      ],
      ["POST", "/api/schedule/publish-at", { kind: "capability", capability: "schedule:manage" }],
      [
        "GET",
        "/api/schedule/translate-availability",
        { kind: "capability", capability: "schedule:manage" },
      ],
      [
        "POST",
        "/api/schedule/translate",
        {
          kind: "capability",
          capability: "schedule:manage",
          emailVerification: "none",
        },
      ],
      [
        "PUT",
        "/api/schedule/:id/translations",
        { kind: "capability", capability: "schedule:manage" },
      ],
      [
        "GET",
        "/api/schedule/owner-candidates",
        { kind: "capability", capability: "schedule:manage" },
      ],
      [
        "GET",
        "/api/schedule/:id/owners",
        { kind: "capability", anyOf: ["schedule:read", "schedule:manage"] },
      ],
      ["GET", "/api/schedule", { kind: "capability", anyOf: ["schedule:read", "schedule:manage"] }],
      ["POST", "/api/schedule/:id/owners", { kind: "capability", capability: "schedule:manage" }],
      [
        "DELETE",
        "/api/schedule/:id/owners/:ownerId",
        { kind: "capability", capability: "schedule:manage" },
      ],
      ["POST", "/api/public/universities/propose", { kind: "authenticated", edition: "global" }],
      [
        "POST",
        "/api/universities/:id/merge",
        { kind: "capability", capability: "intolerances:manage", edition: "global" },
      ],
      [
        "GET",
        "/api/universities/duplicates",
        { kind: "capability", capability: "intolerances:manage" },
      ],
      [
        "POST",
        "/api/universities/duplicates/dismiss",
        { kind: "capability", capability: "intolerances:manage", edition: "global" },
      ],
      ["GET", "/api/universities", { kind: "capability", capability: "intolerances:manage" }],
      ["GET", "/api/me/wallet/apple/:purpose.pkpass", { kind: "authenticated" }],
      [
        "GET",
        "/api/wallet/apple/v1/devices/:deviceLibraryIdentifier/registrations/:passTypeIdentifier",
        { kind: "token", policy: "apple-passkit-web-service", edition: "global" },
      ],
      [
        "GET",
        "/api/wallet/scoped/apple/:purpose.pkpass",
        { kind: "token", policy: "scoped-wallet-access" },
      ],
      [
        "GET",
        "/api/wallet/scoped/google/:purpose",
        { kind: "token", policy: "scoped-wallet-access" },
      ],
      ["GET", "/api/public/event", { kind: "public", anonymousCategory: "public-content" }],
    ] as const;
    for (const [method, url, policy] of expected) {
      expect(declared).toContainEqual({ method, url, policy });
    }
  });
});
