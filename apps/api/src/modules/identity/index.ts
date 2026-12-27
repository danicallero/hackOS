import { createHash } from "node:crypto";
import { verifyJWT } from "better-auth/crypto";
import { fromNodeHeaders } from "better-auth/node";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { config } from "../../config.js";
import { pool } from "../../db/pool.js";
import { consumeRateLimit } from "../../lib/rate-limit.js";
import { findReviewFixtureByEmail } from "../../lib/review-fixture-log.js";
import { setUserIdResolver } from "../../plugins/auth-context.js";
import { BadRequestError, ForbiddenError, TooManyRequestsError } from "../../runtime/errors.js";
import { getRequestContext } from "../../runtime/request-context.js";
import { auth, getBetterAuthSessionToken } from "./auth.js";
import { matchesCredentialPassword } from "./credential-password.js";
import { recordReviewFixtureAuthentication } from "./review-fixture-usage.js";
import { registerResendVerificationRoutes } from "./routes/resend-verification.js";
import { registerRoleGrantRuleRoutes } from "./routes/role-grant-rules.js";
import { registerRoleRoutes } from "./routes/roles.js";
import { registerUiPrefsRoutes } from "./routes/ui-prefs.js";

/** H1-H10 */
export async function registerIdentityModule(app: FastifyInstance): Promise<void> {
  setUserIdResolver(async (req) => {
    // A normal session lookup may refresh a near-expiry session and move an H54 pending-exit
    // deadline.
    const session = await auth.api
      .getSession({
        headers: fromNodeHeaders(req.headers),
        query: { disableRefresh: true, disableCookieCache: true },
      })
      .catch((err) => {
        throw getRequestContext()?.dbCheckoutError ?? err;
      });
    // Lifecycle operations bind deadlines to the exact session. Never log or persist this token.
    req.sessionToken = session?.session.token ?? null;
    return session ? Number(session.user.id) : null;
  });

  // H54: pending accounts must not reach identity routes behind weaker authenticated guards. The
  // Better Auth catch-all is checked in its own handler.
  app.addHook("preHandler", async (request) => {
    const path = request.url.split("?", 1)[0] ?? "";
    if (
      path.startsWith("/api/auth/") &&
      request.routeOptions.config?.routeAccessPolicyExemption === "better-auth-generated"
    )
      return;

    const pending = await pendingAccountForRequest(request);
    const target =
      path === "/api/auth/resend-verification"
        ? await pendingAccountByEmail(emailFromAuthBody(request))
        : null;
    if (!pending && !target) return;
    if (isPendingRecoveryRoute(request.method, path)) return;

    throw pendingAccountBlockedError();
  });

  // Better Auth parses the original body bytes itself; the scoped register keeps the raw parser
  // local.
  await app.register(async (scoped) => {
    const passthroughParser = (
      _req: FastifyRequest,
      body: Buffer,
      done: (err: Error | null, body?: unknown) => void,
    ) => done(null, body);
    scoped.addContentTypeParser("application/json", { parseAs: "buffer" }, passthroughParser);
    scoped.addContentTypeParser(
      "application/x-www-form-urlencoded",
      { parseAs: "buffer" },
      passthroughParser,
    );
    scoped.addContentTypeParser("*", { parseAs: "buffer" }, passthroughParser);

    scoped.route({
      method: ["GET", "POST", "PUT", "PATCH", "DELETE"],
      url: "/api/auth/*",
      config: { routeAccessPolicyExemption: "better-auth-generated" },
      handler: betterAuthPassthrough,
    });
  });

  registerResendVerificationRoutes(app);
  registerRoleRoutes(app);
  registerRoleGrantRuleRoutes(app);
  registerUiPrefsRoutes(app);
}

async function betterAuthPassthrough(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const authPath = request.url.split("?", 1)[0];
  // H2: link scanners use GET, so only a form POST may reach Better Auth's verification handler.
  if (authPath === "/api/auth/verify-email" && ["GET", "HEAD"].includes(request.method)) {
    return reply.code(405).header("allow", "POST").send({ error: "Use the verification page" });
  }
  const verifying = authPath === "/api/auth/verify-email/confirm" && request.method === "POST";
  await guardAuthRoute(request, authPath, verifying);

  const isEmailSignIn = request.method === "POST" && authPath === "/api/auth/sign-in/email";
  const attemptedSignInEmail = isEmailSignIn ? emailFromAuthBody(request) : null;
  if (attemptedSignInEmail) {
    await attachReviewFixtureContext(request, attemptedSignInEmail);
    await limitSignInAccount(attemptedSignInEmail);
  }

  const response = await auth.handler(buildAuthRequest(request, verifying));
  const checkoutError = getRequestContext()?.dbCheckoutError;
  if (response.status >= 500 && checkoutError) throw checkoutError;
  // H54: checked after the failure, so a removal that starts mid-request is covered too.
  if (response.status >= 500 && (await isSessionRefusedByRemoval(request, attemptedSignInEmail))) {
    throw pendingAccountBlockedError();
  }

  // A failed fixture-dashboard signal must not turn a successful sign-in into a 500.
  if (attemptedSignInEmail && response.ok) {
    await recordReviewFixtureAuthentication(pool, attemptedSignInEmail, request.ip).catch((error) =>
      request.log.warn({ err: error }, "review fixture sign-in record failed"),
    );
  }

  reply.status(response.status);
  response.headers.forEach((value, key) => {
    copyAuthResponseHeader(reply, key, value);
  });

  const buf = Buffer.from(await response.arrayBuffer());
  // Return the reply (a thenable that resolves at end-of-stream): with async
  // onSend hooks in the app, `reply.sent` stays false until the raw response
  // ends, and a handler that resolves `undefined` before that makes Fastify
  // fire a second send (ERR_HTTP_HEADERS_SENT as an unhandled rejection).
  return reply.send(buf.length > 0 ? buf : null);
}

async function guardAuthRoute(
  request: FastifyRequest,
  authPath: string | undefined,
  verifying: boolean,
): Promise<void> {
  if (verifying && request.headers.origin !== new URL(config.WEB_URL).origin) {
    throw new ForbiddenError("Verification requires the site origin");
  }
  await enforcePendingBetterAuthRoute(request);
  if (request.method === "POST" && authPath && REVOKE_SESSION_PATHS.has(authPath)) {
    await requireRevokeReauthentication(request);
  }
}

async function attachReviewFixtureContext(request: FastifyRequest, email: string): Promise<void> {
  const fixture = await findReviewFixtureByEmail(pool, email).catch((error) => {
    request.log.warn({ err: error }, "review fixture lookup failed");
    return null;
  });
  if (fixture) request.reviewFixtureContext = fixture;
}

// #559: one attacked account must not consume a venue's shared IP budget. Hashed so emails stay
// out of Valkey keys.
async function limitSignInAccount(email: string): Promise<void> {
  const accountKey = createHash("sha256").update(email).digest("hex");
  const accountLimit = await consumeRateLimit("auth-sign-in-account", accountKey, {
    windowSeconds: 300,
    max: 10,
  });
  if (!accountLimit.allowed) {
    throw new TooManyRequestsError(
      "Too many requests — try again later.",
      accountLimit.retryAfterSeconds,
    );
  }
}

function rewriteToVerificationGet(request: FastifyRequest, url: URL): void {
  const form = Buffer.isBuffer(request.body)
    ? new URLSearchParams(request.body.toString("utf8"))
    : new URLSearchParams();
  const token = form.get("token");
  const callback = form.get("callback");
  if (!token || !callback?.startsWith("/verify-email?") || callback.startsWith("//")) {
    throw new ForbiddenError("Invalid verification request");
  }
  url.pathname = "/api/auth/verify-email";
  url.search = new URLSearchParams({
    token,
    callbackURL: new URL(callback, config.WEB_URL).toString(),
  }).toString();
}

function buildAuthRequest(request: FastifyRequest, verifying: boolean): Request {
  const host = request.headers.host ?? "localhost";
  const url = new URL(request.url, `http://${host}`);
  if (verifying) rewriteToVerificationGet(request, url);

  const headers = requestHeaders(request);
  // #538: a client-forged x-forwarded-for would otherwise bypass Better Auth's rate limiter.
  headers.set("x-forwarded-for", request.ip);

  const init: RequestInit = { method: verifying ? "GET" : request.method, headers };
  const hasBody =
    !verifying && !["GET", "HEAD"].includes(request.method) && Buffer.isBuffer(request.body);
  if (hasBody) init.body = new Uint8Array(request.body as Buffer);
  return new Request(url, init);
}

function copyAuthResponseHeader(reply: FastifyReply, key: string, value: string): void {
  const name = key.toLowerCase();
  // Fastify sets its own.
  if (name === "content-length") return;
  reply.header(key, value);
  // #538: Better Auth's limiter uses `x-retry-after` and bypasses our error handler; clients
  // expect `retry-after`.
  if (name === "x-retry-after") reply.header("retry-after", value);
}

/**
 * Better Auth also accepts form encoding, so the account limit and pending gate must read those
 * emails too.
 */
function authBody(request: FastifyRequest): Record<string, unknown> | null {
  const { body } = request;
  if (!Buffer.isBuffer(body)) {
    return asRecord(body);
  }
  // TextDecoder drops a byte-order mark, as Request.json() does.
  const text = new TextDecoder().decode(body);
  if (isFormEncoded((request.headers["content-type"] ?? "").toLowerCase())) {
    // Better Auth keeps the last of repeated keys.
    return Object.fromEntries(new URLSearchParams(text));
  }
  try {
    return asRecord(JSON.parse(text));
  } catch {
    // Better Auth owns malformed-body validation and its public error shape.
    return null;
  }
}

function isFormEncoded(contentType: string): boolean {
  return (
    !/^application\/([a-z0-9.+-]*\+)?json/.test(contentType) &&
    contentType.includes("application/x-www-form-urlencoded")
  );
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
}

function emailFromAuthBody(request: FastifyRequest): string | null {
  const email = authBody(request)?.email;
  return typeof email === "string" && email.trim() ? email.trim().toLowerCase() : null;
}

type PendingIdentity = { id: number; email: string };

const PENDING_AUTH_SESSION_PATHS = new Set(["/api/auth/get-session", "/api/auth/sign-out"]);

const PENDING_EMAIL_TARGET_PATHS = new Set([
  "/api/auth/sign-in/email",
  "/api/auth/sign-up/email",
  "/api/auth/request-password-reset",
  "/api/auth/send-verification-email",
]);

function pendingAccountBlockedError(): ForbiddenError {
  return new ForbiddenError(
    "This account is being removed; only recovery, status, cancellation, and sign-out are available.",
    { code: "account_removal_pending" },
  );
}

/** H54: only an anonymization still waiting for the venue exit may create or refresh sessions. */
async function isSessionRefusedByRemoval(
  request: FastifyRequest,
  signInEmail: string | null,
): Promise<boolean> {
  const account = signInEmail
    ? await pendingAccountByEmail(signInEmail)
    : await pendingAccountForRequest(request, true);
  if (!account) return false;
  const { rowCount } = await pool.query(
    `SELECT 1
       FROM users
      WHERE id = $1
        AND removal_action = 'anonymize'
        AND removal_requires_exit = true
        AND removal_expires_at > clock_timestamp()`,
    [account.id],
  );
  return rowCount === 0;
}

function isPendingRecoveryRoute(method: string, path: string): boolean {
  return (
    (method === "GET" && (path === "/api/me" || path === "/api/me/removal-status")) ||
    (method === "POST" && path === "/api/me/anonymize/cancel")
  );
}

/**
 * H28: revoking needs a fresh session or the current password; attempts are limited per account
 * so a hijacked session cannot brute-force it.
 */
const REVOKE_FRESH_SECONDS = 24 * 60 * 60;
const REVOKE_SESSION_PATHS = new Set([
  "/api/auth/revoke-session",
  "/api/auth/revoke-sessions",
  "/api/auth/revoke-other-sessions",
]);

async function requireRevokeReauthentication(request: FastifyRequest): Promise<void> {
  const token = await getBetterAuthSessionToken(requestHeaders(request));
  if (!token) return;
  const { rows } = await pool.query<{ user_id: number; fresh: boolean }>(
    `SELECT user_id, created_at > clock_timestamp() - make_interval(secs => $2) AS fresh
       FROM sessions
      WHERE token = $1 AND expires_at > clock_timestamp()`,
    [token, REVOKE_FRESH_SECONDS],
  );
  const session = rows[0];
  if (!session || session.fresh) return;
  const userId = session.user_id;

  const password = revokePasswordFromBody(request);
  if (typeof password !== "string" || password === "") {
    throw new BadRequestError("Re-enter your current password to continue.", {
      code: "session_revoke_reauthentication_required",
    });
  }
  const limit = await consumeRateLimit("auth-revoke-reauth", String(userId), {
    windowSeconds: 300,
    max: 10,
  });
  if (!limit.allowed) {
    throw new TooManyRequestsError("Too many requests — try again later.", limit.retryAfterSeconds);
  }
  if (!(await matchesCredentialPassword(pool, userId, password))) {
    throw new BadRequestError("The current password is incorrect.", {
      code: "session_revoke_reauthentication_invalid",
    });
  }
}

function revokePasswordFromBody(request: FastifyRequest): unknown {
  if (!Buffer.isBuffer(request.body)) return undefined;
  try {
    return (JSON.parse(request.body.toString("utf8")) as { password?: unknown }).password;
  } catch {
    return undefined;
  }
}

function requestHeaders(request: FastifyRequest): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(request.headers)) {
    if (value === undefined) continue;
    headers.set(key, Array.isArray(value) ? value.join(", ") : String(value));
  }
  return headers;
}

async function pendingAccountForRequest(
  request: FastifyRequest,
  includeSignedCookie = false,
): Promise<PendingIdentity | null> {
  const userIds = new Set<number>();
  if (request.userId != null && Number.isInteger(request.userId)) userIds.add(request.userId);

  // Better Auth routes can arrive without a Fastify request user.
  if (includeSignedCookie && userIds.size === 0) {
    const sessionToken = await getBetterAuthSessionToken(requestHeaders(request));
    if (sessionToken) {
      const { rows } = await pool.query<{ user_id: number }>(
        `SELECT user_id
           FROM sessions
          WHERE token = $1 AND expires_at > clock_timestamp()`,
        [sessionToken],
      );
      if (rows[0]) userIds.add(rows[0].user_id);
    }
  }

  if (userIds.size === 0) return null;
  const { rows } = await pool.query<PendingIdentity>(
    `SELECT id, email
       FROM users
      WHERE id = ANY($1::int[])
        AND account_state = 'removal_pending'
      ORDER BY id
      LIMIT 1`,
    [[...userIds]],
  );
  return rows[0] ?? null;
}

async function pendingAccountByEmail(email: string | null): Promise<PendingIdentity | null> {
  if (!email) return null;
  const { rows } = await pool.query<PendingIdentity>(
    `SELECT id, email
       FROM users
      WHERE lower(email) = $1
        AND account_state = 'removal_pending'
      LIMIT 1`,
    [email.toLowerCase()],
  );
  return rows[0] ?? null;
}

async function pendingAccountByResetToken(token: string | null): Promise<PendingIdentity | null> {
  if (!token) return null;
  const { rows } = await pool.query<PendingIdentity>(
    `SELECT u.id, u.email
       FROM verifications v
       JOIN users u ON u.id::text = v.value
      WHERE v.identifier = $1
        AND v.expires_at > clock_timestamp()
        AND u.account_state = 'removal_pending'
      LIMIT 1`,
    [`reset-password:${token}`],
  );
  return rows[0] ?? null;
}

async function pendingAccountByVerificationToken(
  token: string | null,
): Promise<PendingIdentity | null> {
  if (!token) return null;
  try {
    const payload = await verifyJWT<{ email?: unknown }>(token, config.BETTER_AUTH_SECRET);
    if (!payload || typeof payload.email !== "string") return null;
    return pendingAccountByEmail(payload.email);
  } catch {
    return null;
  }
}

async function pendingAuthTarget(
  request: FastifyRequest,
  path: string,
): Promise<PendingIdentity | null> {
  if (PENDING_EMAIL_TARGET_PATHS.has(path)) {
    return pendingAccountByEmail(emailFromAuthBody(request));
  }

  const body = authBody(request);
  if (path === "/api/auth/reset-password") {
    const token = typeof body?.token === "string" ? body.token : null;
    return pendingAccountByResetToken(token);
  }

  if (path.startsWith("/api/auth/reset-password/")) {
    return pendingAccountByResetToken(path.slice("/api/auth/reset-password/".length));
  }

  if (path === "/api/auth/verify-email") {
    const url = new URL(request.url, `http://${request.headers.host ?? "localhost"}`);
    return pendingAccountByVerificationToken(url.searchParams.get("token"));
  }

  if (path === "/api/auth/verify-email/confirm" && Buffer.isBuffer(request.body)) {
    return pendingAccountByVerificationToken(
      new URLSearchParams(request.body.toString("utf8")).get("token"),
    );
  }

  return null;
}

async function enforcePendingBetterAuthRoute(request: FastifyRequest): Promise<void> {
  const path = request.url.split("?", 1)[0] ?? "";
  // Pending accounts are allowed on these paths, so a second session lookup would be wasted.
  if (PENDING_AUTH_SESSION_PATHS.has(path)) return;
  const current = await pendingAccountForRequest(request, true);
  const target = await pendingAuthTarget(request, path);

  // Keeps Better Auth's enumeration-safe sign-up and reset flows for ordinary users.
  if (!current && !target) return;

  // Sign-in is how a pending account recovers after losing its session; a pending session must not
  // switch to another account through it.
  if (path === "/api/auth/sign-in/email" && target && (!current || target.id === current.id)) {
    return;
  }

  throw pendingAccountBlockedError();
}
