import { expo } from "@better-auth/expo";
import { betterAuth } from "better-auth";
import { createEmailVerificationToken } from "better-auth/api";
import { getSessionCookie } from "better-auth/cookies";
import { constantTimeEqual, makeSignature } from "better-auth/crypto";
import { config } from "../../config.js";
import { pool } from "../../db/pool.js";
import { enqueueAuthEmail } from "./outbox.js";
import { valkeyRateLimitStorage } from "./rate-limit-storage.js";

/**
 * Return the raw Better Auth session token represented by a request cookie.
 *
 * Better Auth does not store the raw token in the browser: the cookie value is
 * `${token}.${HMAC-SHA256(token)}` (URL encoded), and production may prefix the
 * cookie name with `__Secure-`.  The auth handler verifies this value before it
 * looks up the session; removal must use the same token when it binds the
 * pending-exit deadline to the session that initiated the request.
 */
export async function getBetterAuthSessionToken(headers: Headers): Promise<string | null> {
  const signedCookie = getSessionCookie(headers, {
    cookieName: "session_token",
    cookiePrefix: "better-auth",
  });
  if (!signedCookie) return null;

  const separator = signedCookie.lastIndexOf(".");
  if (separator <= 0 || separator === signedCookie.length - 1) return null;

  const token = signedCookie.slice(0, separator);
  const signature = signedCookie.slice(separator + 1);
  try {
    const expected = await makeSignature(token, config.BETTER_AUTH_SECRET);
    return constantTimeEqual(expected, signature) ? token : null;
  } catch {
    // Treat malformed/invalid cookies as unauthenticated for this helper. The
    // normal Better Auth resolver remains authoritative for request auth; a
    // removal deadline simply uses its bounded legacy/no-token fallback.
    return null;
  }
}

async function pendingRemovalDeadlineForUser(userId: string | number): Promise<Date | null> {
  const { rows } = await pool.query<{ removal_expires_at: Date | null }>(
    `SELECT removal_expires_at
       FROM users
      WHERE id = $1
        AND account_state = 'removal_pending'
        AND anonymized_at IS NULL
        AND removal_expires_at IS NOT NULL
      FOR SHARE`,
    [userId],
  );
  return rows[0]?.removal_expires_at ?? null;
}

async function pendingRemovalDeadlineForSession(token: string): Promise<Date | null> {
  const { rows } = await pool.query<{ removal_expires_at: Date | null }>(
    `SELECT u.removal_expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.token = $1
        AND u.account_state = 'removal_pending'
        AND u.anonymized_at IS NULL
        AND u.removal_expires_at IS NOT NULL
      FOR SHARE OF u`,
    [token],
  );
  return rows[0]?.removal_expires_at ?? null;
}

function capSessionExpiry(expiresAt: Date | undefined, deadline: Date | null): Date | undefined {
  if (!expiresAt || !deadline || expiresAt <= deadline) return undefined;
  return deadline;
}

/**
 * Origins Better Auth accepts on state-changing auth requests. This is a
 * SEPARATE check from CORS: even with permissive CORS, Better Auth 403s a
 * sign-in whose Origin isn't trusted ("Invalid origin"). The web app runs on a
 * different origin than the API, so it must be listed here. We derive it from
 * the same CORS_ORIGINS the proxy/CORS layer uses (so ops configure one list),
 * plus the API's own base URL and, in dev, the local Next server (:3001).
 */
// Normalize to a bare origin (no trailing slash): Better Auth's callbackURL
// check compares `trustedOrigins entry === new URL(callbackURL).origin`, so a
// trailing slash in WEB_URL/CORS_ORIGINS would fail the match and 403 with
// INVALID_CALLBACK_URL / Invalid origin.
const stripSlash = (s: string) => s.replace(/\/+$/, "");
const WEB_URL = stripSlash(config.WEB_URL);
const webOrigins = config.CORS_ORIGINS.split(",")
  .map((o) => stripSlash(o.trim()))
  .filter(Boolean);
const trustedOrigins = [
  config.BETTER_AUTH_URL,
  WEB_URL,
  ...webOrigins,
  ...(config.isProd ? [] : ["http://localhost:3001"]),
  // The Expo mobile app has no real browser origin; the expo() plugin below
  // stamps this custom scheme on the Origin header of its requests instead.
  `${config.MOBILE_APP_SCHEME}://`,
];

/**
 * Keep the verification token in the fragment so GET scanners and request
 * logs never receive it. The landing page submits it to the guarded POST;
 * Better Auth still owns the actual verification and session issuance.
 */
function withFrontendCallback(token: string, path: string): string {
  // The emailed link opens a web page that asks for a click before calling the
  // API: link scanners (Microsoft Safe Links, antivirus gateways) GET every URL
  // in a message, and a direct GET to the API verified accounts on their own.
  const params = new URLSearchParams({ callback: path });
  return `${WEB_URL}/verify-email?${params.toString()}#token=${encodeURIComponent(token)}`;
}

/**
 * Minted outside Better Auth's send endpoint, which would queue the sign-up
 * template, for reminder emails (H1) and invite acceptance (H10).
 */
export async function createVerificationReminderLink(
  email: string,
  expiresInSeconds: number,
): Promise<string> {
  const token = await createEmailVerificationToken(
    config.BETTER_AUTH_SECRET,
    email,
    undefined,
    expiresInSeconds,
  );
  return withFrontendCallback(token, "/verify-email?verified=1");
}

/**
 * Same-origin guard (#188) for the `next` destination a client asked to be
 * returned to after verification. Only a relative path is accepted — never
 * an absolute URL or a protocol-relative `//host`, which browsers resolve as
 * absolute and would let a crafted sign-up/resend request redirect a user
 * off-site after they click the emailed link.
 */
function isSafeReturnPath(path: string): boolean {
  return path.startsWith("/") && !path.startsWith("//") && !/[\\\p{Cc}]/u.test(path);
}

/**
 * Better Auth bakes the caller's requested `callbackURL` (sign-up/resend's
 * `body.callbackURL` — the web app's own `/verify-email?verified=1&next=...`
 * path) into the `url` it hands `sendVerificationEmail`, itself pointed at
 * the API's own verify endpoint, e.g.
 * `${baseURL}/verify-email?token=...&callbackURL=<encoded>`. We ignore that
 * `url` and build our own via `withFrontendCallback`, so to carry the
 * caller's intended frontend destination through we pull it back out here.
 */
function frontendPathFromBetterAuthUrl(url: string): string | undefined {
  const callbackURL = new URL(url).searchParams.get("callbackURL");
  if (!callbackURL || callbackURL === "/" || !isSafeReturnPath(callbackURL)) return undefined;
  return callbackURL;
}

/**
 * Better Auth instance (H1-H5), mounted inside the Fastify API under
 * /api/auth/* (src/modules/identity/index.ts). Design decisions:
 *
 * - `database: pool` — the raw `pg.Pool` shared with the rest of the app.
 *   Better Auth detects it as a node-postgres pool (duck-typed on `.connect`)
 *   and wraps it in its own Kysely PostgresDialect internally; we never hand
 *   it a second connection pool.
 * - `user.modelName: "users"` + `fields` — Better Auth's user model is NOT a
 *   separate table. It's pointed at the EXISTING `users` table in the
 *   consolidated baseline, with camelCase fields mapped to snake_case columns.
 *   `additionalFields` covers only what Better Auth itself writes at
 *   sign-up/verification time (surname, language); shirt size, food
 *   intolerances, dni, badge id etc. live on the same table but are only
 *   ever touched by this module's own /me and staff routes (profile.ts),
 *   never by Better Auth.
 * - `advanced.database.generateId: "serial"` is the 1.6.x spelling of what
 *   older Better Auth docs call `useNumberId: true` — it defers id
 *   generation to Postgres's own `GENERATED ALWAYS AS IDENTITY`, matching
 *   every other table in this schema instead of Better Auth's default
 *   random-string ids.
 * - `sessions` / `accounts` / `verifications` are hand-written in
 *   the consolidated baseline; the `fields` maps below must match those
 *   schema columns exactly.
 * - `emailAndPassword.autoSignIn: false` is what turns on Better Auth's
 *   built-in generic-duplicate-response path on sign-up (see
 *   node_modules/better-auth dist/api/routes/sign-up.mjs
 *   `shouldReturnGenericDuplicateResponse`): signing up with an email that
 *   already exists returns the exact same `{ token: null, user }` shape as a
 *   real sign-up, so the response never reveals whether the account existed
 *   (H1). Same mechanism is built into `/request-password-reset` (H5) with
 *   no configuration needed.
 * - `revokeSessionsOnPasswordReset: true` is the whole of H5's "resetting my
 *   password closes all my old sessions" requirement.
 * - `sendVerificationEmail` / `sendResetPassword` never send mail directly:
 *   they enqueue a `notification_outbox` row (outbox.ts) for the
 *   notifications workstream to actually deliver.
 * - `disabledPaths` `/update-user` — profile edits go exclusively through
 *   this module's own GET/PATCH /me and staff routes (H7), which apply
 *   field-level restrictions, capability guards and audit() that Better
 *   Auth's generic update-user endpoint doesn't know about.
 * - `plugins: [expo()]` (H4, H55) is the official Better Auth integration for
 *   the mobile app (`apps/mobile`): it overrides the Origin header on Expo's
 *   requests to `MOBILE_APP_SCHEME://` (see trustedOrigins above) and adds the
 *   `/expo-authorization-proxy` endpoint the client's `expoClient()` plugin
 *   needs for its deep-link auth redirect. Session storage on-device is
 *   `expo-secure-store`, driven entirely by the client plugin — nothing else
 *   changes here.
 */
export const auth = betterAuth({
  appName: "hackOS",
  baseURL: config.BETTER_AUTH_URL,
  basePath: "/api/auth",
  secret: config.BETTER_AUTH_SECRET,
  database: pool,
  trustedOrigins,
  databaseHooks: {
    session: {
      create: {
        before: async (session) => {
          const deadline = await pendingRemovalDeadlineForUser(session.userId);
          const expiresAt = capSessionExpiry(session.expiresAt, deadline);
          return expiresAt ? { data: { expiresAt } } : undefined;
        },
      },
      update: {
        before: async (session, context) => {
          let deadline = session.userId
            ? await pendingRemovalDeadlineForUser(session.userId)
            : null;
          if (!deadline && context?.headers) {
            const token = await getBetterAuthSessionToken(context.headers);
            if (token) deadline = await pendingRemovalDeadlineForSession(token);
          }
          const expiresAt = capSessionExpiry(session.expiresAt, deadline);
          return expiresAt ? { data: { expiresAt } } : undefined;
        },
      },
    },
  },
  advanced: {
    database: { generateId: "serial" },
    // In production the web app and API live on different origins (and often
    // different sites), so the session cookie must be cross-site: SameSite=None
    // requires Secure, which the HTTPS proxy provides. In dev everything is
    // http://localhost, where None+Secure wouldn't be stored — keep the Lax
    // default there.
    ...(config.isProd
      ? { defaultCookieAttributes: { sameSite: "none" as const, secure: true } }
      : {}),
    // Better Auth's rate limiter (below) keys on client IP read from this
    // header. `betterAuthPassthrough` (index.ts) always overwrites it with
    // Fastify's own `request.ip` — already resolved correctly per
    // `config.trustProxy` — before forwarding the request here, so pinning
    // to exactly this one header (instead of the library's wider
    // multi-header default) means we're the sole source of truth for it;
    // an untrusted client can't spoof its way past the limiter (#538).
    ipAddress: { ipAddressHeaders: ["x-forwarded-for"] },
  },
  // #538, #559: distributed (Valkey-backed) rate limiting for every /api/auth/*
  // path. Limits are deliberately more generous than Better Auth's built-in
  // defaults (3/10s for sign-in/sign-up) because hackathon venues commonly
  // put many legitimate attendees behind one NAT'd IP — see
  // docs/rate-limiting.md for the full rationale. Sign-in also has a stricter
  // per-account layer in index.ts; this generous IP ceiling catches clients
  // rotating through accounts without letting one attacked account consume a
  // venue's normal shared-IP budget.
  rateLimit: {
    enabled: true,
    customStorage: valkeyRateLimitStorage,
    window: 60,
    max: 60,
    customRules: {
      "/sign-in/email": { window: 300, max: 300 },
      "/sign-up/email": { window: 3600, max: 30 },
      "/request-password-reset": { window: 3600, max: 10 },
      "/reset-password": { window: 900, max: 20 },
      // #847: Requiring the current credential does not remove the need to
      // bound guessing attempts against an authenticated-but-compromised session.
      "/change-password": { window: 900, max: 20 },
      "/verify-email": { window: 3600, max: 30 },
    },
  },
  // HTTP only: auth.api.sendVerificationEmail still works behind the
  // rate-limited resend route (H3).
  disabledPaths: ["/update-user", "/send-verification-email"],
  plugins: [expo()],
  user: {
    modelName: "users",
    fields: {
      emailVerified: "email_verified",
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
    additionalFields: {
      surname: { type: "string", required: true, fieldName: "surname" },
      language: {
        type: "string",
        required: false,
        defaultValue: "en",
        fieldName: "language",
      },
    },
  },
  session: {
    // H28: Better Auth gates list-sessions behind a "fresh" session (created
    // within freshAge, default 1 day) and 403s SESSION_NOT_FRESH otherwise,
    // so Active devices broke for anyone signed in for more than a day.
    // Revoking asks for the password on a stale session (index.ts).
    freshAge: 0,
    modelName: "sessions",
    fields: {
      userId: "user_id",
      expiresAt: "expires_at",
      ipAddress: "ip_address",
      userAgent: "user_agent",
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
  account: {
    modelName: "accounts",
    fields: {
      userId: "user_id",
      accountId: "account_id",
      providerId: "provider_id",
      accessToken: "access_token",
      refreshToken: "refresh_token",
      idToken: "id_token",
      accessTokenExpiresAt: "access_token_expires_at",
      refreshTokenExpiresAt: "refresh_token_expires_at",
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
  verification: {
    modelName: "verifications",
    fields: {
      expiresAt: "expires_at",
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
  emailAndPassword: {
    enabled: true,
    autoSignIn: false,
    // H1 is deliberately sign-in-friendly: an unverified account may create
    // a session and browse/save preparation work. The shared route-policy
    // verification boundary blocks event mutations instead of changing this
    // Better Auth setting, which would also block the allowed sign-in flow.
    requireEmailVerification: false,
    minPasswordLength: 8,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await enqueueAuthEmail(pool, Number(user.id), "auth.reset", {
        name: user.name,
        resetUrl: url,
      });
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    // Clicking the verification link establishes a session and lands the user
    // logged in — they don't have to sign in again after verifying.
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, token, url }) => {
      // Point the browser at the web app's /verify-email page after the API
      // verifies the token (shows a real success page, logged in). If the
      // caller (sign-up or resend-verification) asked to be returned to a
      // specific same-origin destination, honor it (#188).
      const frontendPath = frontendPathFromBetterAuthUrl(url) ?? "/verify-email?verified=1";
      await enqueueAuthEmail(pool, Number(user.id), "auth.verify", {
        name: user.name,
        verifyUrl: withFrontendCallback(token, frontendPath),
      });
    },
  },
});
