import { expo } from "@better-auth/expo";
import { withoutTrailingSlashes } from "@hackos/shared/url";
import { betterAuth } from "better-auth";
import { createAuthMiddleware, createEmailVerificationToken } from "better-auth/api";
import { getSessionCookie } from "better-auth/cookies";
import { constantTimeEqual, makeSignature } from "better-auth/crypto";
import { config } from "../../config.js";
import { pool } from "../../db/pool.js";
import { trimmedNames } from "../../lib/person-name.js";
import { captureError } from "../../runtime/logging.js";
import {
  confirmPromotionalMailOfSignUp,
  dropPromotionalMailOfSignUp,
} from "../notifications/promotional-consent.js";
import { enqueueAuthEmail } from "./outbox.js";
import { valkeyRateLimitStorage } from "./rate-limit-storage.js";

/**
 * The browser cookie is `${token}.${HMAC-SHA256(token)}`, not the raw token. Removal must bind
 * its deadline to the same token the auth handler verifies.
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
  const expected = await makeSignature(token, config.BETTER_AUTH_SECRET);
  return constantTimeEqual(expected, signature) ? token : null;
}

async function pendingRemovalDeadlineForUser(userId: string | number): Promise<Date | null> {
  const { rows } = await pool.query<{ removal_expires_at: Date | null }>(
    `SELECT removal_expires_at
       FROM users
      WHERE id = $1
        AND account_state = 'removal_pending'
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
 * Better Auth 403s state-changing requests whose Origin is not trusted, independently of CORS.
 * Derived from CORS_ORIGINS so operators configure one list.
 */
// Better Auth compares entries to `new URL(callbackURL).origin`, so a trailing slash never
// matches.
const WEB_URL = withoutTrailingSlashes(config.WEB_URL);
const webOrigins = config.CORS_ORIGINS.split(",")
  .map((o) => withoutTrailingSlashes(o.trim()))
  .filter(Boolean);
const trustedOrigins = [
  config.BETTER_AUTH_URL,
  WEB_URL,
  ...webOrigins,
  ...(config.isProd ? [] : ["http://localhost:3001"]),
  // The Expo app has no browser origin; the expo() plugin sends this scheme as Origin.
  `${config.MOBILE_APP_SCHEME}://`,
];

/** The token travels in the fragment so GET scanners and request logs never receive it. */
function withFrontendCallback(token: string, path: string): string {
  // Link scanners GET every URL in a message, so a direct API link would verify accounts on its
  // own.
  const params = new URLSearchParams({ callback: path });
  return `${WEB_URL}/verify-email?${params.toString()}#token=${encodeURIComponent(token)}`;
}

/** H1, H10: minted outside Better Auth's send endpoint, which would queue the sign-up template. */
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

/** #188: blocks open redirects, including protocol-relative `//host`. */
function isSafeReturnPath(path: string): boolean {
  return path.startsWith("/") && !path.startsWith("//") && !/[\\\p{Cc}]/u.test(path);
}

/**
 * We discard Better Auth's `url` and build our own, so the caller's `callbackURL` has to be
 * recovered from it.
 */
function frontendPathFromBetterAuthUrl(url: string): string | undefined {
  const callbackURL = new URL(url).searchParams.get("callbackURL");
  if (!callbackURL || callbackURL === "/" || !isSafeReturnPath(callbackURL)) return undefined;
  return callbackURL;
}

const asksForPromotionalMail = (body: { promotionalMail?: unknown } | undefined) =>
  body?.promotionalMail === true;

/**
 * H1, H5:
 * - A duplicate sign-up answers like a new one only while `autoSignIn` is false (enumeration
 * safety).
 * - `generateId: "serial"` defers ids to Postgres identity columns.
 * - `fields` maps must match the baseline schema columns exactly.
 * - `/update-user` is disabled because it bypasses the H7 field restrictions, capability guards
 * and audit.
 */
export const auth = betterAuth({
  appName: "hackOS",
  baseURL: config.BETTER_AUTH_URL,
  basePath: "/api/auth",
  secret: config.BETTER_AUTH_SECRET,
  database: pool,
  trustedOrigins,
  hooks: {
    // H51: anyone can sign up again with an address nobody has verified, so its consent only stands
    // while every sign-up asked for it. Before the account exists, so a failure leaves nothing half
    // done.
    before: createAuthMiddleware(async ({ path, body }) => {
      if (path !== "/sign-up/email" || asksForPromotionalMail(body)) return;
      if (typeof body?.email === "string") await dropPromotionalMailOfSignUp(body.email);
    }),
  },
  databaseHooks: {
    user: {
      create: {
        // H1: phone keyboards leave a space after a suggested name.
        before: async (user, context) => ({
          data: {
            ...user,
            ...trimmedNames(user),
            ...(asksForPromotionalMail(context?.body) && { promotionalMailAskedAt: new Date() }),
          },
        }),
      },
    },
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
    // Web and API are cross-site in production, which needs SameSite=None with Secure;
    // http://localhost would not store such a cookie.
    ...(config.isProd
      ? { defaultCookieAttributes: { sameSite: "none" as const, secure: true } }
      : {}),
    // #538: the pass-through overwrites this header with `request.ip`, so trusting only it
    // prevents spoofing.
    ipAddress: { ipAddressHeaders: ["x-forwarded-for"] },
  },
  // #538, #559: limits exceed Better Auth's defaults because venues put many attendees behind one
  // NAT (docs/api/rate-limiting.md). Sign-in also has a per-account limit in index.ts.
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
      // #847: a hijacked session must not be able to guess the current password without bound.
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
      promotionalMailAskedAt: {
        type: "date",
        required: false,
        input: false,
        returned: false,
        fieldName: "promotional_mail_asked_at",
      },
    },
  },
  session: {
    // H28: any fresh-age makes list-sessions 403 SESSION_NOT_FRESH for long-lived sessions;
    // revocation is guarded in index.ts instead.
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
    // H1: unverified accounts may sign in and prepare; the route policy blocks event mutations.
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
    autoSignInAfterVerification: true,
    // The address is already verified, so a failure here must not tell the person otherwise: they
    // stay without promotional email, which their settings show.
    afterEmailVerification: async ({ id }) => {
      await confirmPromotionalMailOfSignUp(Number(id)).catch((err: unknown) =>
        captureError("process", err, { step: "promotional consent of a sign-up" }),
      );
    },
    sendVerificationEmail: async ({ user, token, url }) => {
      const frontendPath = frontendPathFromBetterAuthUrl(url) ?? "/verify-email?verified=1";
      await enqueueAuthEmail(pool, Number(user.id), "auth.verify", {
        name: user.name,
        verifyUrl: withFrontendCallback(token, frontendPath),
      });
    },
  },
});
