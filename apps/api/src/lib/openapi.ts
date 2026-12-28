import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import type { FastifyInstance } from "fastify";
import { jsonSchemaTransform, jsonSchemaTransformObject } from "fastify-type-provider-zod";
import { config } from "../config.js";
import { isProbePath, pathMatchesPrefix } from "./request-path.js";
import { openApiSecurityForPolicy } from "./route-policy.js";

// One entry per tag `docsTagFor` can return. Keeps /documentation's sidebar
// grouped and readable instead of an alphabetical dump of every route.
const TAG_DESCRIPTIONS: Record<string, string> = {
  foundation: "Liveness, shared infrastructure and realtime transport.",
  public: "Unauthenticated read-only endpoints for the public event site.",
  auth: "Better Auth session lifecycle (sign up/in/out, verification, password reset).",
  identity: "Users, invites, permissions and the caller's own profile (H1–H10).",
  applications: "Application forms, review, decisions and confirmations (H11–H15).",
  "form-libraries":
    "Question-owned catalogs, participant proposals and organizer curation (H11, H16).",
  projects:
    "Native project drafts, submissions, gallery and queue-facing project records (H16–H21, H44–H46).",
  challenges: "Challenge details, visibility and judging configuration (H44–H46, H49).",
  enterprises: "Enterprise records, memberships and sponsor configuration (H9, H43–H46).",
  queue:
    "Judging queues, shared queue groups, room assignment, TV displays and realtime streams (H29–H46).",
  logistics:
    "Accreditation, badge/presence scanning, schedule, Wallet and on-site activities (H22–H28, H48–H49, H59).",
  event: "Event identity, timing, venue and admission settings (H10, H45, H47).",
  editions:
    "Edition catalog and lifecycle: create, make current, close (read-only) and reopen; the caller's editions (H8, H53).",
  exports: "Application and operational data exports (H54, H56).",
  directory: "Opt-in public participant profiles and their shared details (#934).",
  diary: "The attendee's saved people and sponsor stands (#935).",
  helpdesk: "Helper profiles, categories, help requests and coverage (H61–H67).",
  reports: "Attendee content reports and the organizer moderation inbox (H18).",
  certificates:
    "Attendance certificates, their policy, issue, revocation and verification (#1083).",
  "live-activities": "Participant and staff Live Activities / Live Updates (#966).",
  statistics: "Configurable event statistics and their access controls (H27).",
  sponsors: "Sponsor content, including the sponsor FAQ (H43–H45, H58).",
  notifications: "Announcements and the notification outbox (H47–H51).",
  brand: "The logos and drawings of each edition (#2138, H53).",
  campaigns: "Campaigns with their pieces, versions and deliveries (H50, H52, #1420).",
  translations: "Suggested translations and their review for multilingual content (H50).",
  telemetry: "Low-cardinality browser observations for event-day realtime load (H38, #544).",
  audit: "Read access to the audit trail for sensitive mutations (H53).",
  api: "API routes that do not yet have a domain tag.",
};

type DocsTag = keyof typeof TAG_DESCRIPTIONS;
type TagRule = readonly [tag: DocsTag, matches: (url: string) => boolean];

const underPrefix =
  (...prefixes: string[]) =>
  (url: string) =>
    prefixes.some((prefix) => pathMatchesPrefix(url, prefix));
const matchingPattern = (pattern: RegExp) => (url: string) => pattern.test(url);

/** Ordered: the first matching rule wins, so specific `/api/me/*` families precede broad ones. */
const TAG_RULES: readonly TagRule[] = [
  ["foundation", (url) => isProbePath(url) || pathMatchesPrefix(url, "/api/realtime")],
  ["public", underPrefix("/api/public")],
  ["auth", underPrefix("/api/auth")],
  ["form-libraries", underPrefix("/api/form-libraries")],
  ["reports", underPrefix("/api/reports", "/api/content-reports")],
  [
    "certificates",
    (url) =>
      underPrefix("/api/certificates", "/api/me/certificates")(url) ||
      (url.startsWith("/api/users/") && url.endsWith("/certificates")),
  ],
  ["editions", underPrefix("/api/editions", "/api/me/editions")],
  ["diary", underPrefix("/api/me/diary")],
  ["helpdesk", underPrefix("/api/me/helper-profile")],
  ["live-activities", underPrefix("/api/me/live-activities")],
  ["projects", underPrefix("/api/me/projects")],
  [
    "notifications",
    underPrefix("/api/me/notifications", "/api/me/notification-preferences", "/api/me/push-tokens"),
  ],
  ["applications", underPrefix("/api/me/applications", "/api/me/responses")],
  [
    "directory",
    (url) => pathMatchesPrefix(url, "/api/me/public-profile") || url.includes("/public-profile"),
  ],
  [
    "logistics",
    underPrefix("/api/me/logistics", "/api/me/meal-plan", "/api/me/ticket", "/api/me/wallet"),
  ],
  ["applications", matchingPattern(/^\/api\/users\/[^/]+\/(?:applications|responses)(?:\/|$)/)],
  ["projects", matchingPattern(/^\/api\/users\/[^/]+\/projects(?:\/|$)/)],
  ["sponsors", matchingPattern(/^\/api\/users\/[^/]+\/enterprises(?:\/|$)/)],
  ["logistics", matchingPattern(/^\/api\/users\/[^/]+\/(?:activity|meal-plan|ticket)(?:\/|$)/)],
  [
    "queue",
    matchingPattern(/^\/api\/enterprises\/[^/]+\/(?:assignable-rooms|queue-groups)(?:\/|$)/),
  ],
  ["logistics", underPrefix("/api/event/wallet")],
  [
    "identity",
    underPrefix(
      "/api/me",
      "/api/users",
      "/api/permissions",
      "/api/admin/review-fixtures",
      "/api/invites",
      "/api/profile",
      "/api/roles",
      "/api/role-grant-rules",
      "/api/role-templates",
      "/api/unverified-account-removal",
    ),
  ],
  ["applications", underPrefix("/api/applications", "/api/responses", "/api/files")],
  ["projects", underPrefix("/api/projects", "/api/repos", "/api/github")],
  ["challenges", underPrefix("/api/challenges")],
  ["queue", underPrefix("/api/queue", "/api/tv", "/api/content", "/api/events")],
  [
    "logistics",
    underPrefix(
      "/api/accreditation",
      "/api/activities",
      "/api/degrees",
      "/api/food-intolerances",
      "/api/logistics",
      "/api/presence",
      "/api/scanner",
      "/api/schedule",
      "/api/universities",
      "/api/wallet",
    ),
  ],
  ["notifications", underPrefix("/api/announcements", "/api/notifications", "/api/unsubscribe")],
  ["brand", underPrefix("/api/brand")],
  ["campaigns", underPrefix("/api/campaigns", "/api/discord")],
  ["translations", underPrefix("/api/translations")],
  ["telemetry", underPrefix("/api/telemetry")],
  ["audit", underPrefix("/api/audit")],
  ["enterprises", underPrefix("/api/enterprises")],
  [
    "sponsors",
    underPrefix(
      "/api/sponsor-faq",
      "/api/sponsor-pages",
      "/api/sponsor-merch",
      "/api/sponsor-challenges",
      "/api/sponsor-activities",
    ),
  ],
  ["diary", underPrefix("/api/diary")],
  ["helpdesk", underPrefix("/api/helpdesk")],
  ["event", underPrefix("/api/event")],
  ["exports", underPrefix("/api/exports")],
  ["directory", underPrefix("/api/directory")],
  ["statistics", underPrefix("/api/statistics")],
  ["live-activities", underPrefix("/api/live-activities")],
];

function docsTagFor(url: string): DocsTag {
  return TAG_RULES.find(([, matches]) => matches(url))?.[0] ?? "api";
}

function routeMethodOf(method: unknown): string {
  if (typeof method === "string") return method;
  return Array.isArray(method) ? String(method[0] ?? "GET") : "GET";
}

function addAuthOperation(
  paths: Record<string, Record<string, unknown>>,
  path: string,
  method: "get" | "post",
  operation: Record<string, unknown>,
): void {
  if (!paths[path]) paths[path] = {};
  if (paths[path][method]) return;
  paths[path][method] = operation;
}

function withAuthDocs(openapiObject: Record<string, unknown>): Record<string, unknown> {
  const paths = ((openapiObject.paths as Record<string, Record<string, unknown>> | undefined) ??
    {}) as Record<string, Record<string, unknown>>;

  delete paths["/api/auth/{*}"];

  addAuthOperation(paths, "/api/auth/sign-up/email", "post", {
    tags: ["auth"],
    summary: "Sign up (email/password)",
    description:
      "Create an account. An address that already has one gets the same answer and creates nothing. `promotionalMail` asks for promotional email: it becomes consent when the address is verified, and another sign-up without it before then takes it back (H1, H51).",
    security: [],
    requestBody: {
      required: true,
      content: {
        "application/json": {
          schema: {
            type: "object",
            required: ["email", "password", "name", "surname"],
            properties: {
              email: { type: "string", format: "email" },
              password: { type: "string", minLength: 8 },
              name: { type: "string" },
              surname: { type: "string" },
              language: { type: "string", enum: ["en", "es", "gl"] },
              promotionalMail: { type: "boolean", default: false },
            },
          },
        },
      },
    },
  });

  addAuthOperation(paths, "/api/auth/sign-in/email", "post", {
    tags: ["auth"],
    summary: "Sign in (email/password)",
    description: "Authenticate and set the session cookie.",
    security: [],
    requestBody: {
      required: true,
      content: {
        "application/json": {
          schema: {
            type: "object",
            required: ["email", "password"],
            properties: {
              email: { type: "string", format: "email" },
              password: { type: "string" },
            },
          },
        },
      },
    },
  });

  addAuthOperation(paths, "/api/auth/sign-out", "post", {
    tags: ["auth"],
    summary: "Sign out",
    description: "Invalidate the current session.",
  });

  addAuthOperation(paths, "/api/auth/get-session", "get", {
    tags: ["auth"],
    summary: "Get current session",
    description: "Resolve the active session from cookies/headers.",
    security: [{ sessionToken: [] }, { bearerToken: [] }],
  });

  addAuthOperation(paths, "/api/auth/list-sessions", "get", {
    tags: ["auth"],
    summary: "List my signed-in devices",
    description:
      "Every active session of the authenticated user (token, user agent, last activity), for the Active devices list in Profile and account. Needs only a valid session, however old.",
    security: [{ sessionToken: [] }, { bearerToken: [] }],
  });

  addAuthOperation(paths, "/api/auth/revoke-session", "post", {
    tags: ["auth"],
    summary: "Sign out one device",
    description:
      "Revokes one of the authenticated user's sessions, identified by its `token`. A session signed in more than 24 hours ago must also send the current `password`; without it the call answers 400 `session_revoke_reauthentication_required`, and a wrong one 400 `session_revoke_reauthentication_invalid`.",
    security: [{ sessionToken: [] }, { bearerToken: [] }],
    requestBody: {
      required: true,
      content: {
        "application/json": {
          schema: {
            type: "object",
            required: ["token"],
            properties: { token: { type: "string" }, password: { type: "string" } },
          },
        },
      },
    },
  });

  addAuthOperation(paths, "/api/auth/revoke-other-sessions", "post", {
    tags: ["auth"],
    summary: "Sign out every other device",
    description:
      "Revokes all of the authenticated user's sessions except the current one. A session signed in more than 24 hours ago must also send the current `password`; without it the call answers 400 `session_revoke_reauthentication_required`, and a wrong one 400 `session_revoke_reauthentication_invalid`.",
    security: [{ sessionToken: [] }, { bearerToken: [] }],
    requestBody: {
      required: false,
      content: {
        "application/json": {
          schema: { type: "object", properties: { password: { type: "string" } } },
        },
      },
    },
  });

  addAuthOperation(paths, "/api/auth/request-password-reset", "post", {
    tags: ["auth"],
    summary: "Request password reset",
    description: "Queue a reset email (enumeration-safe response).",
    security: [],
    requestBody: {
      required: true,
      content: {
        "application/json": {
          schema: {
            type: "object",
            required: ["email"],
            properties: { email: { type: "string", format: "email" } },
          },
        },
      },
    },
  });

  addAuthOperation(paths, "/api/auth/reset-password", "post", {
    tags: ["auth"],
    summary: "Reset password",
    description: "Reset password using a token from reset email.",
    security: [],
    requestBody: {
      required: true,
      content: {
        "application/json": {
          schema: {
            type: "object",
            required: ["token", "newPassword"],
            properties: {
              token: { type: "string" },
              newPassword: { type: "string", minLength: 8 },
            },
          },
        },
      },
    },
  });

  addAuthOperation(paths, "/api/auth/change-password", "post", {
    tags: ["auth"],
    summary: "Change password",
    description:
      "Change the authenticated user's password after verifying the current password. Revokes every other session and replaces the current session.",
    security: [{ sessionToken: [] }, { bearerToken: [] }],
    requestBody: {
      required: true,
      content: {
        "application/json": {
          schema: {
            type: "object",
            required: ["currentPassword", "newPassword", "revokeOtherSessions"],
            properties: {
              currentPassword: { type: "string" },
              newPassword: { type: "string", minLength: 8 },
              revokeOtherSessions: { type: "boolean", enum: [true] },
            },
          },
        },
      },
    },
  });

  addAuthOperation(paths, "/api/auth/verify-email", "get", {
    tags: ["auth"],
    summary: "Verify email",
    description:
      "Read-only scanner-safe endpoint; returns 405. The web verification page submits the token deliberately to POST /api/auth/verify-email/confirm.",
    security: [],
    parameters: [
      {
        name: "token",
        in: "query",
        required: true,
        schema: { type: "string" },
      },
    ],
  });

  addAuthOperation(paths, "/api/auth/verify-email/confirm", "post", {
    tags: ["auth"],
    summary: "Confirm email after user action",
    description:
      "Accepts the verification page's form POST from the configured web origin, invokes Better Auth's verification handler, and redirects to the safe callback. The token is sent in the body, never in the request URL.",
    security: [],
  });

  openapiObject.paths = paths;
  return openapiObject;
}

/** `version` is read by the caller: `package.json` is a different relative path from `src/` and from the bundled `dist/`. */
export async function registerApiDocs(app: FastifyInstance, version: string): Promise<void> {
  await app.register(swagger, {
    openapi: {
      info: {
        title: "hackOS API",
        version,
        description:
          "Hackathon management API. Routes are grouped by domain below; " +
          "each schema is the single source of truth for both validation and " +
          "this document — see CLAUDE.md's documentation-sync rule before " +
          "adding a route without a summary/description.",
      },
      servers: [{ url: config.BETTER_AUTH_URL, description: "This deployment" }],
      tags: Object.entries(TAG_DESCRIPTIONS).map(([name, description]) => ({
        name,
        description,
      })),
      components: {
        securitySchemes: {
          sessionToken: {
            type: "apiKey",
            in: "cookie",
            name: "session_token",
            description: "Session cookie from /api/auth/sign-in/email",
          },
          bearerToken: {
            type: "http",
            scheme: "bearer",
            bearerFormat: "token",
            description: "Optional token auth for non-browser clients",
          },
        },
      },
    },
    transform: (input) => {
      const transformed = jsonSchemaTransform(input);
      const schema = (transformed.schema ?? {}) as Record<string, unknown>;
      if (transformed.url === "/api/auth/{*}" || transformed.url === "/api/auth/*") {
        schema.hide = true;
        return { ...transformed, schema };
      }
      const method = routeMethodOf(input.route?.method);
      const tag = docsTagFor(transformed.url);

      if (!("tags" in schema)) schema.tags = [tag];
      if (!("summary" in schema)) schema.summary = `${method} ${transformed.url}`;
      if (!("description" in schema)) {
        // Flags routes that shipped without a hand-written description, so
        // it's obvious in /documentation rather than silently blank — fix by
        // adding `description` to the route's schema (CLAUDE.md doc rule).
        schema.description = "No description yet — add one to this route's schema.";
      }
      const policy = input.route?.config?.routeAccessPolicy;
      if (policy) {
        schema.security = openApiSecurityForPolicy(policy);
      }

      return { ...transformed, schema };
    },
    transformObject: (input) => withAuthDocs(jsonSchemaTransformObject(input)),
  });
  await app.register(swaggerUi, {
    routePrefix: "/documentation",
    uiConfig: { persistAuthorization: true },
  });
}
