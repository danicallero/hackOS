import Fastify from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import {
  describeRoutePolicy,
  emailVerificationForRoute,
  openApiSecurityForPolicy,
  type RouteAccessPolicy,
  registerRoutePolicyInfrastructure,
} from "../src/lib/route-policy.js";

describe("RouteAccessPolicy infrastructure", () => {
  const apps: ReturnType<typeof Fastify>[] = [];

  afterEach(async () => {
    await Promise.all(apps.splice(0).map((app) => app.close()));
  });

  it("fails registration of an application route without mandatory metadata", () => {
    const app = Fastify();
    apps.push(app);
    registerRoutePolicyInfrastructure(app);

    expect(() => app.get("/api/private", async () => ({ ok: true }))).toThrow(
      "missing mandatory RouteAccessPolicy metadata",
    );
  });

  it("records declared policies and permits only the narrow Better Auth exemption", () => {
    const app = Fastify();
    apps.push(app);
    registerRoutePolicyInfrastructure(app);
    app.get(
      "/api/public/example",
      { config: { routeAccessPolicy: { kind: "public", anonymousCategory: "public-content" } } },
      async () => ({ ok: true }),
    );
    app.route({
      method: "GET",
      url: "/api/auth/*",
      config: { routeAccessPolicyExemption: "better-auth-generated" },
      handler: async () => ({ ok: true }),
    });

    expect(app.routePolicyLedger).toContainEqual({
      method: "GET",
      url: "/api/public/example",
      policy: { kind: "public", anonymousCategory: "public-content" },
    });
    expect(app.routePolicyExemptions).toEqual([
      { url: "/api/auth/*", exemption: "better-auth-generated" },
    ]);
    expect(() =>
      app.get(
        "/api/not-auth",
        { config: { routeAccessPolicyExemption: "better-auth-generated" } },
        async () => ({ ok: true }),
      ),
    ).toThrow("limited to /api/auth/*");
  });

  it("permits contextual collection policies without inventing a resource locator", () => {
    const app = Fastify();
    apps.push(app);
    registerRoutePolicyInfrastructure(app);
    const policy: RouteAccessPolicy = { kind: "contextual", policy: "challenge:list" };

    app.get("/api/challenges", { config: { routeAccessPolicy: policy } }, async () => ({
      ok: true,
    }));

    expect(app.routePolicyLedger).toContainEqual({
      method: "GET",
      url: "/api/challenges",
      policy,
    });
  });

  it("retains and validates resource locators for resource-bound contextual policies", () => {
    const app = Fastify();
    apps.push(app);
    registerRoutePolicyInfrastructure(app);
    const policy: RouteAccessPolicy = {
      kind: "contextual",
      policy: "project:read",
      resource: { source: "params", field: "projectId" },
    };

    app.get("/api/projects/:projectId", { config: { routeAccessPolicy: policy } }, async () => ({
      ok: true,
    }));

    expect(app.routePolicyLedger).toContainEqual({
      method: "GET",
      url: "/api/projects/:projectId",
      policy,
    });
  });

  it("rejects malformed contextual policy metadata when registering a route", () => {
    const app = Fastify();
    apps.push(app);
    registerRoutePolicyInfrastructure(app);

    expect(() =>
      app.get(
        "/api/projects/:projectId",
        {
          config: {
            routeAccessPolicy: {
              kind: "contextual",
              policy: "project:read",
              resource: { source: "path", field: "projectId" },
            } as unknown as RouteAccessPolicy,
          },
        },
        async () => ({ ok: true }),
      ),
    ).toThrow("invalid contextual resource source");
    expect(() =>
      app.get(
        "/api/reviews/:reviewId",
        {
          config: {
            routeAccessPolicy: {
              kind: "contextual",
              policy: "review:read",
              resource: { source: "params", field: "reviewId.." },
            } as unknown as RouteAccessPolicy,
          },
        },
        async () => ({ ok: true }),
      ),
    ).toThrow("invalid contextual resource field");
    expect(() =>
      app.get(
        "/api/rooms",
        {
          config: {
            routeAccessPolicy: {
              kind: "contextual",
              policy: "",
            } as unknown as RouteAccessPolicy,
          },
        },
        async () => ({ ok: true }),
      ),
    ).toThrow("empty contextual policy");
  });

  it("rejects malformed public, token, and capability metadata at registration", () => {
    const app = Fastify();
    apps.push(app);
    registerRoutePolicyInfrastructure(app);
    const route = (url: string, policy: unknown) =>
      app.get(url, { config: { routeAccessPolicy: policy as RouteAccessPolicy } }, async () => ({
        ok: true,
      }));

    expect(() =>
      route("/api/public/bad", { kind: "public", anonymousCategory: "anything" }),
    ).toThrow("invalid public category");
    expect(() => route("/api/token/bad", { kind: "token", policy: " " })).toThrow(
      "empty token policy",
    );
    expect(() =>
      route("/api/capability/bad", { kind: "capability", capability: "not:real" }),
    ).toThrow("unknown capability");
    expect(() => route("/api/kind/bad", { kind: "role" })).toThrow("unknown policy kind");
    expect(() => route("/api/array/bad", { kind: "capability", anyOf: "users:read" })).toThrow(
      "malformed capability policy",
    );
    expect(() => route("/api/array/value-bad", { kind: "capability", allOf: [1] })).toThrow(
      "malformed capability policy",
    );
  });

  it("derives OpenAPI security from policy instead of a path allowlist", () => {
    expect(openApiSecurityForPolicy({ kind: "public", anonymousCategory: "public-tv" })).toEqual(
      [],
    );
    expect(openApiSecurityForPolicy({ kind: "token", policy: "passkit" })).toEqual([]);
    expect(openApiSecurityForPolicy({ kind: "capability", capability: "queue:admin" })).toEqual([
      { sessionToken: [] },
      { bearerToken: [] },
    ]);
    expect(openApiSecurityForPolicy({ kind: "authenticated" })).toEqual([
      { sessionToken: [] },
      { bearerToken: [] },
    ]);
  });

  it("defaults every authenticated mutation to H1 verification and preserves explicit boundaries", () => {
    expect(emailVerificationForRoute("GET", { kind: "authenticated" })).toBe("none");
    expect(emailVerificationForRoute("POST", { kind: "authenticated" })).toBe("caller");
    expect(
      emailVerificationForRoute("PATCH", { kind: "capability", capability: "users:write" }),
    ).toBe("caller");
    expect(
      emailVerificationForRoute("PUT", {
        kind: "authenticated",
        emailVerification: "none",
      }),
    ).toBe("none");
    expect(
      emailVerificationForRoute("POST", {
        kind: "token",
        policy: "application-confirmation",
        emailVerification: "target",
      }),
    ).toBe("target");
    expect(describeRoutePolicy({ kind: "authenticated", emailVerification: "none" }, "POST")).toBe(
      "authenticated + email-verification:none",
    );
  });

  it("rejects caller verification on public/token routes and target verification elsewhere", () => {
    const app = Fastify();
    apps.push(app);
    registerRoutePolicyInfrastructure(app);

    expect(() =>
      app.post(
        "/api/public/bad-verification",
        {
          config: {
            routeAccessPolicy: {
              kind: "public",
              anonymousCategory: "public-content",
              emailVerification: "caller",
            },
          },
        },
        async () => ({ ok: true }),
      ),
    ).toThrow("cannot require caller email verification");

    expect(() =>
      app.post(
        "/api/auth/bad-verification",
        {
          config: {
            routeAccessPolicy: {
              kind: "token",
              policy: "test",
              emailVerification: "caller",
            },
          },
        },
        async () => ({ ok: true }),
      ),
    ).toThrow("cannot require caller email verification");

    expect(() =>
      app.post(
        "/api/capability/bad-target",
        {
          config: {
            routeAccessPolicy: {
              kind: "capability",
              capability: "users:write",
              emailVerification: "target",
            },
          },
        },
        async () => ({ ok: true }),
      ),
    ).toThrow("only for token access");
  });

  it("rejects the remaining malformed shapes at registration", () => {
    const app = Fastify();
    apps.push(app);
    registerRoutePolicyInfrastructure(app);
    const route = (url: string, policy: unknown) =>
      app.get(url, { config: { routeAccessPolicy: policy as RouteAccessPolicy } }, async () => ({
        ok: true,
      }));

    expect(() => route("/api/m/null", {})).toThrow("invalid policy metadata");
    expect(() => route("/api/m/ev", { kind: "authenticated", emailVerification: "x" })).toThrow(
      "invalid email-verification requirement",
    );
    expect(() => route("/api/m/edition", { kind: "authenticated", edition: "x" })).toThrow(
      "invalid edition scope",
    );
    expect(() =>
      route("/api/m/mixed", { kind: "capability", capability: "users:read", allOf: [1] }),
    ).toThrow("malformed capability policy");
    expect(() =>
      route("/api/m/two", { kind: "capability", capability: "users:read", anyOf: ["users:read"] }),
    ).toThrow("exactly one");
    expect(() => route("/api/m/none", { kind: "capability" })).toThrow("exactly one");
    expect(() => route("/api/m/empty", { kind: "capability", allOf: [] })).toThrow(
      "empty capability policy",
    );
    expect(() => route("/api/m/ctx-empty", { kind: "contextual", policy: "" })).toThrow(
      "empty contextual policy",
    );
    expect(() =>
      route("/api/m/ctx-field", {
        kind: "contextual",
        policy: "p",
        resource: { source: "params", field: "a..b" },
      }),
    ).toThrow("invalid contextual resource field");
    expect(() =>
      route("/api/m/ctx-source", {
        kind: "contextual",
        policy: "p",
        resource: { source: "cookie", field: "id" },
      }),
    ).toThrow("invalid contextual resource source");
  });

  it("describes every policy kind", () => {
    expect(describeRoutePolicy({ kind: "public", anonymousCategory: "health" })).toBe(
      "public:health",
    );
    expect(describeRoutePolicy({ kind: "token", policy: "passkit" })).toBe("token:passkit");
    expect(describeRoutePolicy({ kind: "authenticated" })).toBe("authenticated");
    expect(describeRoutePolicy({ kind: "capability", capability: "users:read" })).toBe(
      "capability:users:read",
    );
    expect(describeRoutePolicy({ kind: "capability", allOf: ["users:read", "users:write"] })).toBe(
      "capability:allOf(users:read,users:write)",
    );
    expect(describeRoutePolicy({ kind: "capability", anyOf: ["users:read"] })).toBe(
      "capability:anyOf(users:read)",
    );
    expect(
      describeRoutePolicy(
        {
          kind: "contextual",
          policy: "p",
          resource: { source: "params", field: "id" },
          edition: "global",
        },
        "GET",
      ),
    ).toBe("contextual:p (params.id) + edition:global");
    expect(describeRoutePolicy({ kind: "contextual", policy: "p" }, "POST")).toBe(
      "contextual:p + email-verification:caller",
    );
  });
});
