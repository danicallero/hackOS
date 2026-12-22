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
    expect(declared).toHaveLength(99);
    expect(declared).toContainEqual({
      method: "POST",
      url: "/api/me/notifications/:id/unread",
      policy: { kind: "authenticated", emailVerification: "none", edition: "global" },
    });
    expect(declared).toContainEqual({
      method: "GET",
      url: "/api/announcements/targeting-options",
      policy: { kind: "capability", capability: "announcements:manage" },
    });
    expect(declared).toContainEqual({
      method: "GET",
      url: "/api/logistics/people",
      policy: {
        kind: "capability",
        anyOf: [
          "accredit:scan",
          "presence:scan",
          "activity:scan",
          "logistics:stats",
          "schedule:manage",
        ],
      },
    });
    expect(declared).toContainEqual({
      method: "GET",
      url: "/api/presence/hours/export.csv",
      policy: { kind: "capability", capability: "logistics:stats" },
    });
    expect(declared).toContainEqual({
      method: "GET",
      url: "/api/presence/hours/:userId/export.csv",
      policy: { kind: "capability", capability: "logistics:stats" },
    });
    expect(declared).toContainEqual({
      method: "GET",
      url: "/api/audit/actions",
      policy: { kind: "capability", capability: "audit:read" },
    });
    expect(declared).toContainEqual({
      method: "GET",
      url: "/api/audit/:id",
      policy: { kind: "capability", capability: "audit:read" },
    });
    expect(declared).toContainEqual({
      method: "GET",
      url: "/api/announcements/recipient-candidates",
      policy: { kind: "capability", capability: "announcements:manage" },
    });
    expect(declared).toContainEqual({
      method: "GET",
      url: "/api/announcements/translate-availability",
      policy: { kind: "capability", capability: "announcements:manage" },
    });
    expect(declared).toContainEqual({
      method: "POST",
      url: "/api/announcements/translate",
      policy: {
        kind: "capability",
        capability: "announcements:manage",
        emailVerification: "none",
      },
    });
    expect(declared).toContainEqual({
      method: "GET",
      url: "/api/schedule/audience-roles",
      policy: { kind: "capability", anyOf: ["schedule:read", "schedule:manage"] },
    });
    expect(declared).toContainEqual({
      method: "POST",
      url: "/api/schedule/publish-at",
      policy: { kind: "capability", capability: "schedule:manage" },
    });
    expect(declared).toContainEqual({
      method: "GET",
      url: "/api/schedule/translate-availability",
      policy: { kind: "capability", capability: "schedule:manage" },
    });
    expect(declared).toContainEqual({
      method: "POST",
      url: "/api/schedule/translate",
      policy: {
        kind: "capability",
        capability: "schedule:manage",
        emailVerification: "none",
      },
    });
    expect(declared).toContainEqual({
      method: "PUT",
      url: "/api/schedule/:id/translations",
      policy: { kind: "capability", capability: "schedule:manage" },
    });
    expect(declared).toContainEqual({
      method: "GET",
      url: "/api/schedule/owner-candidates",
      policy: { kind: "capability", capability: "schedule:manage" },
    });
    expect(declared).toContainEqual({
      method: "GET",
      url: "/api/schedule/:id/owners",
      policy: { kind: "capability", anyOf: ["schedule:read", "schedule:manage"] },
    });
    expect(declared).toContainEqual({
      method: "GET",
      url: "/api/schedule",
      policy: { kind: "capability", anyOf: ["schedule:read", "schedule:manage"] },
    });
    expect(declared).toContainEqual({
      method: "POST",
      url: "/api/schedule/:id/owners",
      policy: { kind: "capability", capability: "schedule:manage" },
    });
    expect(declared).toContainEqual({
      method: "DELETE",
      url: "/api/schedule/:id/owners/:ownerId",
      policy: { kind: "capability", capability: "schedule:manage" },
    });
    expect(declared).toContainEqual({
      method: "POST",
      url: "/api/public/universities/propose",
      policy: { kind: "authenticated", edition: "global" },
    });
    expect(declared).toContainEqual({
      method: "POST",
      url: "/api/universities/:id/normalize",
      policy: { kind: "capability", capability: "intolerances:manage", edition: "global" },
    });
    expect(declared).toContainEqual({
      method: "GET",
      url: "/api/me/wallet/apple/:purpose.pkpass",
      policy: { kind: "authenticated" },
    });
    expect(declared).toContainEqual({
      method: "GET",
      url: "/api/wallet/apple/v1/devices/:deviceLibraryIdentifier/registrations/:passTypeIdentifier",
      policy: { kind: "token", policy: "apple-passkit-web-service", edition: "global" },
    });
    expect(declared).toContainEqual({
      method: "GET",
      url: "/api/wallet/scoped/apple/:purpose.pkpass",
      policy: { kind: "token", policy: "scoped-wallet-access" },
    });
    expect(declared).toContainEqual({
      method: "GET",
      url: "/api/wallet/scoped/google/:purpose",
      policy: { kind: "token", policy: "scoped-wallet-access" },
    });
    expect(declared).toContainEqual({
      method: "GET",
      url: "/api/public/event",
      policy: { kind: "public", anonymousCategory: "public-content" },
    });
  });
});
