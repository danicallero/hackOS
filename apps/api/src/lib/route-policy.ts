import { ALL_CAPABILITIES, type Capability } from "@hackos/shared/capabilities";
import type { FastifyInstance, FastifyRequest, RouteOptions } from "fastify";
import { pool } from "../db/pool.js";
import { assertEditionWritable, requestEditionOverride } from "./edition.js";
import { requireVerifiedEmail } from "./email-verification.js";
import { ConflictError } from "./errors.js";
import { isProbePath } from "./request-path.js";

/**
 * H1's verification boundary. `caller` is enforced by the shared
 * preHandler; `target` is for session-less token protocols whose service must
 * check the user named by the token; `none` is reserved for account/security
 * lifecycle, read-only POSTs, and reversible preparation work.
 */
export type EmailVerificationRequirement = "caller" | "target" | "none";

/**
 * Multi-edition write scope (docs/multi-edition-plan.md §3). Mutations are
 * `scoped` by default: they change data of the viewed edition and are
 * rejected while it is closed. Routes that change only global data (account,
 * profile, preferences, devices, catalogs, the edition lifecycle itself)
 * declare `global`. Routes that write the current edition's singleton
 * settings (event_config and the other id=1 settings rows) declare `current`:
 * they are also rejected while viewing any other edition. A participant's own
 * after-event record that stays valid once the edition closes (self-issued
 * attendance certificates) declares `self-service`: it writes the viewed
 * edition even while it is closed.
 */
export type EditionWriteScope = "scoped" | "current" | "global" | "self-service";

interface RouteAccessOptions {
  emailVerification?: EmailVerificationRequirement;
  edition?: EditionWriteScope;
}

/**
 * Machine-readable API access contract (H8, H53).  Route modules declare one
 * of these in `config.routeAccessPolicy`; it is both the audit ledger source
 * and the input for the shared authorization pre-handlers.
 */
export type AnonymousAccessCategory =
  | "health"
  | "metrics"
  | "public-content"
  | "public-announcement"
  | "public-tv"
  | "public-invalidation"
  | "telemetry";

export type RouteAccessPolicy = (
  | { kind: "public"; anonymousCategory: AnonymousAccessCategory }
  | { kind: "token"; policy: string }
  | { kind: "authenticated" }
  | {
      kind: "capability";
      capability?: Capability;
      allOf?: readonly Capability[];
      anyOf?: readonly Capability[];
    }
  | {
      kind: "contextual";
      policy: string;
      /**
       * Omit for collection/global policies whose resolver derives context
       * from the authenticated caller rather than a single route resource.
       */
      resource?: ContextualResourceLocator;
    }
) &
  RouteAccessOptions;

/** Identifies the route input a contextual resolver must bind to. */
export interface ContextualResourceLocator {
  /** The parameter/query/body location holding the resource identifier. */
  source: "params" | "query" | "body";
  /** Dot-separated field path within that location. */
  field: string;
}

/**
 * Named relationship policy contract shared by domain modules.  Resolvers
 * must load and cross-check the target resource rather than trusting a parent
 * id supplied separately by the caller.
 */
export interface ContextualPolicyResolver<Resource> {
  readonly name: string;
  resolve(request: FastifyRequest, locator: ContextualResourceLocator): Promise<Resource>;
  authorize(request: FastifyRequest, resource: Resource): Promise<void>;
}

export interface RoutePolicyLedgerRow {
  method: string;
  url: string;
  policy: RouteAccessPolicy;
}

export interface RoutePolicyExemption {
  url: string;
  exemption: "better-auth-generated";
}

declare module "fastify" {
  interface FastifyContextConfig {
    routeAccessPolicy?: RouteAccessPolicy;
    /** Only Better Auth's raw generated handler may use this exemption. */
    routeAccessPolicyExemption?: "better-auth-generated";
  }

  interface FastifyInstance {
    routePolicyLedger: RoutePolicyLedgerRow[];
    routePolicyExemptions: RoutePolicyExemption[];
  }
}

function isApplicationRoute(route: RouteOptions): boolean {
  return isProbePath(route.url) || route.url.startsWith("/api/");
}

function policyError(route: RouteOptions, problem: string): Error {
  return new Error(`Route ${String(route.method)} ${route.url} ${problem}`);
}

const EMAIL_VERIFICATION_VALUES: readonly string[] = ["caller", "target", "none"];
const EDITION_SCOPES: readonly string[] = ["scoped", "current", "global", "self-service"];
const PUBLIC_CATEGORIES: readonly string[] = [
  "health",
  "metrics",
  "public-content",
  "public-announcement",
  "public-tv",
  "public-invalidation",
  "telemetry",
];
const CONTEXTUAL_RESOURCE_SOURCES: readonly string[] = ["params", "query", "body"];

function assertVerificationAndEdition(policy: RouteAccessPolicy, route: RouteOptions): void {
  const { emailVerification, edition } = policy;
  if (emailVerification !== undefined && !EMAIL_VERIFICATION_VALUES.includes(emailVerification)) {
    throw policyError(route, "has an invalid email-verification requirement");
  }
  if (emailVerification === "caller" && (policy.kind === "public" || policy.kind === "token")) {
    throw policyError(route, `cannot require caller email verification for ${policy.kind} access`);
  }
  if (edition !== undefined && !EDITION_SCOPES.includes(edition)) {
    throw policyError(route, "has an invalid edition scope");
  }
  if (emailVerification === "target" && policy.kind !== "token") {
    throw policyError(route, "can require target email verification only for token access");
  }
}

function isBlank(value: unknown): boolean {
  return typeof value !== "string" || value.trim().length === 0;
}

function declaredCapabilities(policy: CapabilityPolicy): readonly Capability[] {
  return policy.capability
    ? [policy.capability]
    : [...(policy.allOf ?? []), ...(policy.anyOf ?? [])];
}

function hasMalformedCapabilityShape(policy: CapabilityPolicy): boolean {
  if (policy.capability !== undefined && typeof policy.capability !== "string") return true;
  if (policy.allOf !== undefined && !Array.isArray(policy.allOf)) return true;
  if (policy.anyOf !== undefined && !Array.isArray(policy.anyOf)) return true;
  return [...(policy.allOf ?? []), ...(policy.anyOf ?? [])].some(
    (capability) => typeof capability !== "string",
  );
}

function assertCapabilityPolicy(policy: CapabilityPolicy, route: RouteOptions): void {
  if (hasMalformedCapabilityShape(policy)) {
    throw policyError(route, "has malformed capability policy");
  }
  const alternatives = [policy.capability, policy.allOf, policy.anyOf].filter(
    (value) => value !== undefined,
  );
  if (alternatives.length !== 1) {
    throw policyError(route, "must declare exactly one capability, allOf, or anyOf policy");
  }
  const declared = declaredCapabilities(policy);
  if (declared.length === 0) throw policyError(route, "has an empty capability policy");
  const unknown = declared.filter((capability) => !ALL_CAPABILITIES.includes(capability));
  if (unknown.length > 0) {
    throw policyError(route, `declares unknown capability ${unknown.join(", ")}`);
  }
}

function assertContextualResource(resource: ContextualResourceLocator, route: RouteOptions): void {
  if (
    typeof resource !== "object" ||
    resource === null ||
    !CONTEXTUAL_RESOURCE_SOURCES.includes(resource.source)
  ) {
    throw policyError(route, "has an invalid contextual resource source");
  }
  if (
    isBlank(resource.field) ||
    resource.field.split(".").some((segment) => segment.length === 0)
  ) {
    throw policyError(route, "has an invalid contextual resource field");
  }
}

type PolicyOfKind<K extends RouteAccessPolicy["kind"]> = Extract<RouteAccessPolicy, { kind: K }>;
type CapabilityPolicy = PolicyOfKind<"capability">;

type KindValidators = {
  [K in RouteAccessPolicy["kind"]]: (policy: PolicyOfKind<K>, route: RouteOptions) => void;
};

const KIND_VALIDATORS: KindValidators = {
  public: (policy, route) => {
    if (!PUBLIC_CATEGORIES.includes(policy.anonymousCategory)) {
      throw policyError(route, "has an invalid public category");
    }
  },
  token: (policy, route) => {
    if (isBlank(policy.policy)) throw policyError(route, "has an empty token policy");
  },
  authenticated: () => {},
  capability: assertCapabilityPolicy,
  contextual: (policy, route) => {
    if (isBlank(policy.policy)) throw policyError(route, "has an empty contextual policy");
    if (policy.resource !== undefined) assertContextualResource(policy.resource, route);
  },
};

function validatePolicy(policy: RouteAccessPolicy, route: RouteOptions): void {
  if (!policy || typeof policy !== "object" || !("kind" in policy)) {
    throw policyError(route, "has invalid policy metadata");
  }
  assertVerificationAndEdition(policy, route);
  const validate = Object.hasOwn(KIND_VALIDATORS, policy.kind)
    ? (KIND_VALIDATORS[policy.kind] as (p: RouteAccessPolicy, r: RouteOptions) => void)
    : undefined;
  if (!validate) throw policyError(route, "has unknown policy kind");
  validate(policy, route);
}

/** Adds the route-policy ledger and mandatory enforcement hook. */
export function registerRoutePolicyInfrastructure(app: FastifyInstance): void {
  const ledger: RoutePolicyLedgerRow[] = [];
  const exemptions: RoutePolicyExemption[] = [];
  app.decorate("routePolicyLedger", ledger);
  app.decorate("routePolicyExemptions", exemptions);
  app.addHook("preHandler", async (request) => {
    const policy = request.routeOptions.config?.routeAccessPolicy;
    if (!policy) return;
    // The single closed-edition write guard: one place for every mutation.
    // This hook runs before the route's own requireAuth/requireCapability, so an
    // anonymous caller is left to those (401, not a misleading 409); the
    // database guard (HKE01) still backs any anonymous write that gets through.
    if (
      request.userId != null &&
      MUTATION_METHODS.has(request.method.toUpperCase()) &&
      policy.edition !== "global"
    ) {
      if (policy.edition === "current" && requestEditionOverride() !== null) {
        throw new ConflictError("Settings can only be changed in the current edition");
      }
      await assertEditionWritable(request, pool, {
        selfServiceAfterClose: policy.edition === "self-service",
      });
    }
    if (emailVerificationForRoute(request.method, policy) === "caller") {
      await requireVerifiedEmail(request);
    }
  });
  app.addHook("onRoute", (route) => {
    if (!isApplicationRoute(route)) return;

    const exemption = route.config?.routeAccessPolicyExemption;
    if (exemption === "better-auth-generated") {
      if (route.url !== "/api/auth/*") {
        throw new Error("The Better Auth route-policy exemption is limited to /api/auth/*");
      }
      if (!exemptions.some((entry) => entry.url === route.url && entry.exemption === exemption)) {
        exemptions.push({ url: route.url, exemption });
      }
      return;
    }

    const policy = route.config?.routeAccessPolicy;
    if (!policy) {
      throw new Error(
        `Application route ${String(route.method)} ${route.url} is missing mandatory RouteAccessPolicy metadata`,
      );
    }
    validatePolicy(policy, route);
    const methods = Array.isArray(route.method) ? route.method : [route.method];
    for (const method of methods) ledger.push({ method, url: route.url, policy });
  });
}

const MUTATION_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Resolve the effective H1 verification rule for a declared route. Mutating
 * authenticated/capability/contextual routes are protected by default so a
 * newly added event mutation cannot silently bypass H1. Routes that are
 * account lifecycle, read-only despite using POST, or reversible preparation
 * must opt out with `emailVerification: "none"`.
 */
export function emailVerificationForRoute(
  method: string,
  policy: RouteAccessPolicy,
): EmailVerificationRequirement {
  if (policy.emailVerification) return policy.emailVerification;
  if (
    MUTATION_METHODS.has(method.toUpperCase()) &&
    policy.kind !== "public" &&
    policy.kind !== "token"
  ) {
    return "caller";
  }
  return "none";
}

function describeCapabilityPolicy(policy: CapabilityPolicy): string {
  if (policy.capability) return `capability:${policy.capability}`;
  if (policy.allOf) return `capability:allOf(${policy.allOf.join(",")})`;
  return `capability:anyOf(${policy.anyOf?.join(",")})`;
}

function describeContextualPolicy(policy: PolicyOfKind<"contextual">): string {
  const resource = policy.resource ? ` (${policy.resource.source}.${policy.resource.field})` : "";
  return `contextual:${policy.policy}${resource}`;
}

const KIND_DESCRIBERS: { [K in RouteAccessPolicy["kind"]]: (policy: PolicyOfKind<K>) => string } = {
  public: (policy) => `public:${policy.anonymousCategory}`,
  token: (policy) => `token:${policy.policy}`,
  authenticated: () => "authenticated",
  capability: describeCapabilityPolicy,
  contextual: describeContextualPolicy,
};

/** Stable, human-readable representation shared by the audit script and tests. */
export function describeRoutePolicy(policy: RouteAccessPolicy, method?: string): string {
  const describe = KIND_DESCRIBERS[policy.kind] as (p: RouteAccessPolicy) => string;
  const description = describe(policy);
  const requirement = method ? emailVerificationForRoute(method, policy) : policy.emailVerification;
  const explicitRequirement = policy.emailVerification !== undefined;
  const withVerification =
    requirement && (requirement !== "none" || explicitRequirement)
      ? `${description} + email-verification:${requirement}`
      : description;
  return policy.edition && policy.edition !== "scoped"
    ? `${withVerification} + edition:${policy.edition}`
    : withVerification;
}

/** OpenAPI's session/bearer marker derives exclusively from route policy. */
export function openApiSecurityForPolicy(policy: RouteAccessPolicy): Array<Record<string, []>> {
  return policy.kind === "public" || policy.kind === "token"
    ? []
    : [{ sessionToken: [] }, { bearerToken: [] }];
}

/**
 * Wraps a policy into the shape route registration's `config` field expects:
 * `config: routeAccessConfig(policy)`. Every domain module was hand-rolling
 * this same one-line closure; centralized here so the wrapping stays
 * consistent as `RouteAccessPolicy` evolves.
 */
export function routeAccessConfig(routeAccessPolicy: RouteAccessPolicy): {
  routeAccessPolicy: RouteAccessPolicy;
} {
  return { routeAccessPolicy };
}

/**
 * Wraps a policy into a route-options fragment meant to be spread directly
 * into the object passed to `r.get`/`r.post`/etc: `...routeAccessOption(policy)`.
 */
export function routeAccessOption(routeAccessPolicy: RouteAccessPolicy): {
  config: { routeAccessPolicy: RouteAccessPolicy };
} {
  return { config: { routeAccessPolicy } };
}
