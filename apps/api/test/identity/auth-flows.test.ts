import "./env.js";
import { describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { createApplication } from "../applications/fixtures.js";
import { asUser, buildTestApp, ensureApplicationFormVersion, useTestApp } from "../helpers.js";

/**
 * Better Auth integration (H1-H5): real sign-up/sign-in/sign-out against
 * Postgres through the mounted /api/auth/* handler — no mocks, verifying the
 * snake_case column mapping in src/modules/identity/auth.ts against the
 * consolidated baseline schema.
 */

const getApp = useTestApp();

const SIGNUP = {
  email: "ada@example.com",
  password: "correct-horse-9",
  name: "Ada",
  surname: "Lovelace",
  language: "es",
};

async function signUp(a: App, overrides: Partial<typeof SIGNUP> & { callbackURL?: string } = {}) {
  return a.inject({
    method: "POST",
    url: "/api/auth/sign-up/email",
    payload: { ...SIGNUP, ...overrides },
  });
}

async function signIn(a: App, email: string, password: string) {
  return a.inject({ method: "POST", url: "/api/auth/sign-in/email", payload: { email, password } });
}

async function latestVerificationToken(email: string): Promise<string> {
  const { pool } = await import("../../src/db/pool.js");
  const { rows } = await pool.query(
    `SELECT o.payload FROM notification_outbox o JOIN users u ON u.id = o.user_id
     WHERE u.email = $1 AND o.payload->>'template' = 'auth.verify'
     ORDER BY o.id DESC LIMIT 1`,
    [email],
  );
  return new URLSearchParams(new URL(rows[0].payload.vars.verifyUrl as string).hash.slice(1)).get(
    "token",
  ) as string;
}

async function verifyEmail(a: App, token: string) {
  return a.inject({
    method: "POST",
    url: "/api/auth/verify-email/confirm",
    headers: {
      origin: "http://localhost:3001",
      "content-type": "application/x-www-form-urlencoded",
    },
    payload: new URLSearchParams({ token, callback: "/verify-email?verified=1" }).toString(),
  });
}

function sessionCookie(res: { headers: Record<string, unknown> }): string {
  const setCookie = res.headers["set-cookie"];
  const cookies = Array.isArray(setCookie) ? setCookie : [String(setCookie)];
  const session = cookies.find((c) => c.includes("session_token"));
  expect(session, "expected a session_token set-cookie").toBeTruthy();
  return (session as string).split(";")[0] as string;
}

function rawSessionToken(cookie: string): string {
  const value = cookie.slice(cookie.indexOf("=") + 1);
  const signed = decodeURIComponent(value);
  const separator = signed.lastIndexOf(".");
  expect(separator).toBeGreaterThan(0);
  return signed.slice(0, separator);
}

describe("H1 sign-up", () => {
  it("creates the user in the EXISTING users table with mapped snake_case columns", async () => {
    const a = await getApp();
    const res = await signUp(a);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.user.email).toBe(SIGNUP.email);

    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query(`SELECT * FROM users WHERE email = $1`, [SIGNUP.email]);
    expect(rows).toHaveLength(1);
    expect(rows[0].name).toBe("Ada");
    expect(rows[0].surname).toBe("Lovelace");
    expect(rows[0].language).toBe("es");
    expect(rows[0].email_verified).toBe(false);
    expect(typeof rows[0].id).toBe("number");

    // credential account row with the password hash
    const { rows: accounts } = await pool.query(
      `SELECT provider_id, password FROM accounts WHERE user_id = $1`,
      [rows[0].id],
    );
    expect(accounts).toHaveLength(1);
    expect(accounts[0].provider_id).toBe("credential");
    expect(accounts[0].password).toBeTruthy();
    expect(accounts[0].password).not.toContain(SIGNUP.password);
  });

  it("queues the verification email into notification_outbox instead of sending (H1)", async () => {
    const a = await getApp();
    await signUp(a);
    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query(
      `SELECT o.* FROM notification_outbox o JOIN users u ON u.id = o.user_id WHERE u.email = $1`,
      [SIGNUP.email],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].channel).toBe("email");
    expect(rows[0].category).toBe("auth");
    expect(rows[0].status).toBe("queued");
    expect(rows[0].payload.template).toBe("auth.verify");
    // The link opens a web confirmation page; it must not hit the API directly,
    // or link scanners would verify the account on their own.
    expect(rows[0].payload.vars.verifyUrl).toContain("#token=");
    expect(rows[0].payload.vars.verifyUrl).not.toContain("/api/auth/");
  });

  it("does not reveal whether an email already exists (H1)", async () => {
    const a = await getApp();
    const first = await signUp(a);
    expect(first.statusCode).toBe(200);
    const dup = await signUp(a, { name: "Impostor" });
    // enumeration-safe: identical shape and status, no error
    expect(dup.statusCode).toBe(200);
    expect(dup.json().user.email).toBe(SIGNUP.email);
    expect(dup.json().token).toBeNull();

    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM users WHERE email = $1`, [
      SIGNUP.email,
    ]);
    expect(rows[0].n).toBe(1); // no second row created
  });
});

describe("H4 sign-in / sign-out", () => {
  it("logs in, resolves req.userId via the session cookie, and truly revokes on sign-out", async () => {
    const a = await getApp();
    await signUp(a);
    const login = await signIn(a, SIGNUP.email, SIGNUP.password);
    expect(login.statusCode).toBe(200);
    const cookie = sessionCookie(login);

    // CRITICAL wiring: /api/me resolves through setUserIdResolver -> Better Auth session
    const me = await a.inject({ method: "GET", url: "/api/me", headers: { cookie } });
    expect(me.statusCode).toBe(200);
    expect(me.json().email).toBe(SIGNUP.email);

    // server-side session row exists
    const { pool } = await import("../../src/db/pool.js");
    const { rows: sessions } = await pool.query(
      `SELECT s.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.email = $1`,
      [SIGNUP.email],
    );
    expect(sessions.length).toBeGreaterThanOrEqual(1);

    const out = await a.inject({
      method: "POST",
      url: "/api/auth/sign-out",
      headers: { cookie },
      payload: {},
    });
    expect(out.statusCode).toBe(200);

    // the revoked session no longer authenticates — also gone server-side
    const meAfter = await a.inject({ method: "GET", url: "/api/me", headers: { cookie } });
    expect(meAfter.statusCode).toBe(401);
    const { rows: after } = await pool.query(
      `SELECT s.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.email = $1`,
      [SIGNUP.email],
    );
    expect(after).toHaveLength(0);
  });

  it("rejects a wrong password", async () => {
    const a = await getApp();
    await signUp(a);
    const bad = await signIn(a, SIGNUP.email, "wrong-password-1");
    expect(bad.statusCode).toBe(401);
  });
});

describe("H1 verified-email transaction boundary", () => {
  it("allows unverified sign-in, reads and drafts, then unlocks submit after verification", async () => {
    const a = await getApp();
    const email = "unverified-boundary@example.com";
    await signUp(a, { email });
    const login = await signIn(a, email, SIGNUP.password);
    expect(login.statusCode).toBe(200);
    const cookie = sessionCookie(login);

    const me = await a.inject({ method: "GET", url: "/api/me", headers: { cookie } });
    expect(me.statusCode).toBe(200);
    expect(me.json().emailVerified).toBe(false);

    const { pool } = await import("../../src/db/pool.js");
    const { rows: users } = await pool.query(`SELECT id FROM users WHERE email = $1`, [email]);
    const blockedByRoutePolicy = await a.inject({
      method: "POST",
      url: "/api/public/universities/propose",
      headers: { "x-test-user-id": String(users[0].id) },
      payload: { name: "Route policy should block this" },
    });
    expect(blockedByRoutePolicy.statusCode).toBe(403);
    expect(blockedByRoutePolicy.json().error.details.code).toBe("email_not_verified");

    const applicationId = await createApplication({
      type: "participant",
      ask_shirt_size: false,
      ask_food_intolerances: false,
    });
    const draft = await a.inject({
      method: "PUT",
      url: `/api/applications/${applicationId}/response`,
      headers: { cookie },
      payload: { responses: { motivation: "I am ready" } },
    });
    expect(draft.statusCode).toBe(200);

    const read = await a.inject({
      method: "GET",
      url: `/api/applications/${applicationId}/response`,
      headers: { cookie },
    });
    expect(read.statusCode).toBe(200);

    const blocked = await a.inject({
      method: "POST",
      url: `/api/applications/${applicationId}/response/submit`,
      headers: { cookie },
      payload: { food_intolerances: [] },
    });
    expect(blocked.statusCode).toBe(403);
    expect(blocked.json().error.details.code).toBe("email_not_verified");

    const verify = await a.inject({
      method: "POST",
      url: "/api/auth/verify-email/confirm",
      headers: {
        origin: "http://localhost:3001",
        "content-type": "application/x-www-form-urlencoded",
      },
      payload: new URLSearchParams({
        token: await latestVerificationToken(email),
        callback: "/verify-email?verified=1",
      }).toString(),
    });
    expect(verify.statusCode).toBe(302);

    const afterVerification = await a.inject({
      method: "GET",
      url: "/api/me",
      headers: { cookie },
    });
    expect(afterVerification.json().emailVerified).toBe(true);

    const submitted = await a.inject({
      method: "POST",
      url: `/api/applications/${applicationId}/response/submit`,
      headers: { cookie },
      payload: { food_intolerances: [] },
    });
    expect(submitted.statusCode).toBe(200);
    expect(submitted.json().response.status).toBe("review");
  });

  it("does not let an unverified account use an acceptance token as a transaction", async () => {
    const a = await getApp();
    const email = "unverified-token-boundary@example.com";
    await signUp(a, { email });
    const { pool } = await import("../../src/db/pool.js");
    const { rows: users } = await pool.query(`SELECT id FROM users WHERE email = $1`, [email]);
    const userId = users[0].id as number;
    const applicationId = await createApplication({
      type: "participant",
      ask_shirt_size: false,
      ask_food_intolerances: false,
    });
    const applicationId2 = await createApplication({
      name: "Second participant form",
      type: "participant",
      ask_shirt_size: false,
      ask_food_intolerances: false,
    });

    async function createAcceptedToken(
      formId: number,
    ): Promise<{ token: string; responseId: number }> {
      const token = `confirmation-${crypto.randomUUID()}`;
      const { rows: tokenRows } = await pool.query(
        `INSERT INTO email_verification_tokens (token, type, email, user_id, expires_at)
         VALUES ($1, 'spot_confirmation', $2, $3, now() + interval '1 hour') RETURNING id`,
        [token, email, userId],
      );
      const formVersionId = await ensureApplicationFormVersion(formId);
      const { rows: responseRows } = await pool.query(
        `INSERT INTO application_responses
           (user_id, application_id, application_form_version_id, status, responses,
            decision_sent_at, confirmation_token_id)
         VALUES ($1, $2, $3, 'accepted', '{}'::jsonb, now(), $4) RETURNING id`,
        [userId, formId, formVersionId, tokenRows[0].id],
      );
      return { token, responseId: responseRows[0].id as number };
    }

    const confirmation = await createAcceptedToken(applicationId);
    const blockedConfirm = await a.inject({
      method: "POST",
      url: "/api/applications/confirm",
      headers: asUser(userId),
      payload: { token: confirmation.token },
    });
    expect(blockedConfirm.statusCode).toBe(403);
    expect(blockedConfirm.json().error.details.code).toBe("email_not_verified");

    const blockedDeclineToken = await createAcceptedToken(applicationId2);
    const blockedDecline = await a.inject({
      method: "POST",
      url: "/api/applications/decline",
      payload: { token: blockedDeclineToken.token },
    });
    expect(blockedDecline.statusCode).toBe(403);
    expect(blockedDecline.json().error.details.code).toBe("email_not_verified");

    const { rows: unchanged } = await pool.query(
      `SELECT status FROM application_responses WHERE id = ANY($1::int[]) ORDER BY id`,
      [[confirmation.responseId, blockedDeclineToken.responseId]],
    );
    expect(unchanged.map((row: { status: string }) => row.status)).toEqual([
      "accepted",
      "accepted",
    ]);

    await a.inject({
      method: "POST",
      url: "/api/auth/verify-email/confirm",
      headers: {
        origin: "http://localhost:3001",
        "content-type": "application/x-www-form-urlencoded",
      },
      payload: new URLSearchParams({
        token: await latestVerificationToken(email),
        callback: "/verify-email?verified=1",
      }).toString(),
    });
    const confirmed = await a.inject({
      method: "POST",
      url: "/api/applications/confirm",
      headers: asUser(userId),
      payload: { token: confirmation.token },
    });
    expect(confirmed.statusCode).toBe(200);
  });
});

describe("H2 verify email", () => {
  async function extractVerifyToken(email: string): Promise<string> {
    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query(
      `SELECT o.payload FROM notification_outbox o JOIN users u ON u.id = o.user_id
       WHERE u.email = $1 AND o.payload->>'template' = 'auth.verify'
       ORDER BY o.id DESC LIMIT 1`,
      [email],
    );
    const url = rows[0].payload.vars.verifyUrl as string;
    return new URLSearchParams(new URL(url).hash.slice(1)).get("token") as string;
  }

  it("verifies via the emailed link and flips users.email_verified", async () => {
    const a = await getApp();
    await signUp(a);
    const token = await extractVerifyToken(SIGNUP.email);
    const res = await verifyEmail(a, token);
    expect(res.statusCode).toBe(302);

    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query(`SELECT email_verified FROM users WHERE email = $1`, [
      SIGNUP.email,
    ]);
    expect(rows[0].email_verified).toBe(true);
  });

  it("never verifies on a scanner GET or a cross-origin POST", async () => {
    const a = await getApp();
    await signUp(a);
    const token = await extractVerifyToken(SIGNUP.email);
    const get = await a.inject({ method: "GET", url: `/api/auth/verify-email?token=${token}` });
    expect(get.statusCode).toBe(405);
    const head = await a.inject({ method: "HEAD", url: `/api/auth/verify-email?token=${token}` });
    expect([404, 405]).toContain(head.statusCode);
    const forged = await a.inject({
      method: "POST",
      url: "/api/auth/verify-email/confirm",
      headers: {
        origin: "https://evil.example",
        "content-type": "application/x-www-form-urlencoded",
      },
      payload: new URLSearchParams({ token, callback: "/verify-email?verified=1" }).toString(),
    });
    expect(forged.statusCode).toBe(403);
    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query("SELECT email_verified FROM users WHERE email = $1", [
      SIGNUP.email,
    ]);
    expect(rows[0].email_verified).toBe(false);
  });

  it("an already-used link answers 'already verified' instead of erroring (H2)", async () => {
    const a = await getApp();
    await signUp(a);
    const token = await extractVerifyToken(SIGNUP.email);
    await verifyEmail(a, token);
    const again = await verifyEmail(a, token);
    expect(again.statusCode).toBe(302);
    expect(again.headers.location).toContain("verified=1");
  });
});

describe("H5 password reset", () => {
  it("accepts the mobile deep link and redirects the emailed token back into the app", async () => {
    const a = await getApp();
    await signUp(a);

    const request = await a.inject({
      method: "POST",
      url: "/api/auth/request-password-reset",
      payload: { email: SIGNUP.email, redirectTo: "hackos://reset-password" },
    });
    expect(request.statusCode).toBe(200);

    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query(
      `SELECT o.payload FROM notification_outbox o JOIN users u ON u.id = o.user_id
       WHERE u.email = $1 AND o.payload->>'template' = 'auth.reset' ORDER BY o.id DESC LIMIT 1`,
      [SIGNUP.email],
    );
    const resetUrl = new URL(rows[0].payload.vars.resetUrl as string);
    expect(resetUrl.searchParams.get("callbackURL")).toBe("hackos://reset-password");

    const callback = await a.inject({
      method: "GET",
      url: `${resetUrl.pathname}${resetUrl.search}`,
    });
    expect(callback.statusCode).toBe(302);
    expect(callback.headers.location).toMatch(/^hackos:\/\/reset-password\?token=/);
  });

  it("redirects an Android-style web callback to the browser reset form with its token", async () => {
    const a = await getApp();
    await signUp(a);
    const { config } = await import("../../src/config.js");
    const webResetUrl = `${config.WEB_URL.replace(/\/+$/, "")}/reset-password`;

    const request = await a.inject({
      method: "POST",
      url: "/api/auth/request-password-reset",
      payload: { email: SIGNUP.email, redirectTo: webResetUrl },
    });
    expect(request.statusCode).toBe(200);

    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query(
      `SELECT o.payload FROM notification_outbox o JOIN users u ON u.id = o.user_id
       WHERE u.email = $1 AND o.payload->>'template' = 'auth.reset' ORDER BY o.id DESC LIMIT 1`,
      [SIGNUP.email],
    );
    const resetUrl = new URL(rows[0].payload.vars.resetUrl as string);
    expect(resetUrl.searchParams.get("callbackURL")).toBe(webResetUrl);

    const callback = await a.inject({
      method: "GET",
      url: `${resetUrl.pathname}${resetUrl.search}`,
    });
    expect(callback.statusCode).toBe(302);
    const location = new URL(callback.headers.location as string);
    expect(`${location.origin}${location.pathname}`).toBe(webResetUrl);
    expect(location.searchParams.get("token")).toBeTruthy();

    const reset = await a.inject({
      method: "POST",
      url: "/api/auth/reset-password",
      payload: { token: location.searchParams.get("token"), newPassword: "browser-reset-1" },
    });
    expect(reset.statusCode).toBe(200);
  });

  it("same response whether the email exists or not, and the reset email is queued", async () => {
    const a = await getApp();
    await signUp(a);

    const real = await a.inject({
      method: "POST",
      url: "/api/auth/request-password-reset",
      payload: { email: SIGNUP.email },
    });
    const fake = await a.inject({
      method: "POST",
      url: "/api/auth/request-password-reset",
      payload: { email: "nobody@example.com" },
    });
    expect(real.statusCode).toBe(200);
    expect(fake.statusCode).toBe(200);
    expect(real.json()).toEqual(fake.json());

    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query(
      `SELECT o.payload FROM notification_outbox o JOIN users u ON u.id = o.user_id
       WHERE u.email = $1 AND o.payload->>'template' = 'auth.reset'`,
      [SIGNUP.email],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].payload.vars.resetUrl).toContain("/api/auth/reset-password/");
  });

  it("resetting the password revokes ALL existing sessions (H5)", async () => {
    const a = await getApp();
    await signUp(a);
    const s1 = sessionCookie(await signIn(a, SIGNUP.email, SIGNUP.password));
    const s2 = sessionCookie(await signIn(a, SIGNUP.email, SIGNUP.password));

    await a.inject({
      method: "POST",
      url: "/api/auth/request-password-reset",
      payload: { email: SIGNUP.email },
    });
    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query(
      `SELECT o.payload FROM notification_outbox o JOIN users u ON u.id = o.user_id
       WHERE u.email = $1 AND o.payload->>'template' = 'auth.reset' ORDER BY o.id DESC LIMIT 1`,
      [SIGNUP.email],
    );
    const resetUrl = rows[0].payload.vars.resetUrl as string;
    const token = new URL(resetUrl).pathname.split("/").pop() as string;

    const reset = await a.inject({
      method: "POST",
      url: "/api/auth/reset-password",
      payload: { token, newPassword: "brand-new-pass-1" },
    });
    expect(reset.statusCode).toBe(200);

    for (const cookie of [s1, s2]) {
      const me = await a.inject({ method: "GET", url: "/api/me", headers: { cookie } });
      expect(me.statusCode).toBe(401);
    }

    // old password dead, new one works
    expect((await signIn(a, SIGNUP.email, SIGNUP.password)).statusCode).toBe(401);
    expect((await signIn(a, SIGNUP.email, "brand-new-pass-1")).statusCode).toBe(200);
  });
});

describe("#847 authenticated password change", () => {
  it("verifies the current password, keeps this browser in a replacement session, and revokes others", async () => {
    const a = await getApp();
    await signUp(a);
    const firstSession = sessionCookie(await signIn(a, SIGNUP.email, SIGNUP.password));
    const otherSession = sessionCookie(await signIn(a, SIGNUP.email, SIGNUP.password));
    const newPassword = "new-authenticated-pass-1";

    const changed = await a.inject({
      method: "POST",
      url: "/api/auth/change-password",
      headers: { cookie: firstSession },
      payload: {
        currentPassword: SIGNUP.password,
        newPassword,
        revokeOtherSessions: true,
      },
    });
    expect(changed.statusCode).toBe(200);
    const replacementSession = sessionCookie(changed);

    // Better Auth deletes all old sessions, including the initiating one, and
    // creates a replacement session for the browser that changed the password.
    for (const cookie of [firstSession, otherSession]) {
      const me = await a.inject({ method: "GET", url: "/api/me", headers: { cookie } });
      expect(me.statusCode).toBe(401);
    }
    expect(
      (await a.inject({ method: "GET", url: "/api/me", headers: { cookie: replacementSession } }))
        .statusCode,
    ).toBe(200);
    expect((await signIn(a, SIGNUP.email, SIGNUP.password)).statusCode).toBe(401);
    expect((await signIn(a, SIGNUP.email, newPassword)).statusCode).toBe(200);
  });

  it("rejects an incorrect current password without changing the credential", async () => {
    const a = await getApp();
    await signUp(a);
    const cookie = sessionCookie(await signIn(a, SIGNUP.email, SIGNUP.password));

    const changed = await a.inject({
      method: "POST",
      url: "/api/auth/change-password",
      headers: { cookie },
      payload: {
        currentPassword: "not-the-current-password",
        newPassword: "new-authenticated-pass-1",
        revokeOtherSessions: true,
      },
    });
    expect(changed.statusCode).toBe(400);
    expect(changed.json().code).toBe("INVALID_PASSWORD");
    expect((await signIn(a, SIGNUP.email, SIGNUP.password)).statusCode).toBe(200);
    expect((await signIn(a, SIGNUP.email, "new-authenticated-pass-1")).statusCode).toBe(401);
  });
});

describe("H54 pending identity boundary", () => {
  it("allows only recovery/session reads and sign-out around Better Auth generated routes", async () => {
    const a = await getApp();
    const email = "pending-auth-boundary@example.com";
    await signUp(a, { email });
    const login = await signIn(a, email, SIGNUP.password);
    expect(login.statusCode).toBe(200);
    const cookie = sessionCookie(login);

    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query(`SELECT id FROM users WHERE email = $1`, [email]);
    const userId = rows[0].id as number;
    await pool.query(
      `UPDATE users
          SET account_state = 'removal_pending',
              removal_action = 'anonymize',
              removal_requires_exit = true,
              removal_expires_at = clock_timestamp() + interval '1 hour',
              removal_idempotency_key = 'pending-auth-boundary-removal'
        WHERE id = $1`,
      [userId],
    );

    const status = await a.inject({
      method: "GET",
      url: "/api/me/removal-status",
      headers: { cookie },
    });
    expect(status.statusCode).toBe(200);

    // Better Auth refreshes sessions that enter its update window. A pending
    // account may still read its session, but that refresh must stay inside
    // the already-captured recovery deadline.
    await pool.query(
      `UPDATE sessions SET expires_at = now() + interval '10 minutes' WHERE token = $1`,
      [rawSessionToken(cookie)],
    );
    const refreshedSession = await a.inject({
      method: "GET",
      url: "/api/auth/get-session",
      headers: { cookie },
    });
    expect(refreshedSession.statusCode).toBe(200);
    const { rows: refreshedRows } = await pool.query(
      `SELECT s.expires_at, u.removal_expires_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
        WHERE s.token = $1`,
      [rawSessionToken(cookie)],
    );
    expect(new Date(refreshedRows[0].expires_at).getTime()).toBeLessThanOrEqual(
      new Date(refreshedRows[0].removal_expires_at).getTime(),
    );

    const profileMutation = await a.inject({
      method: "PATCH",
      url: "/api/me",
      headers: { cookie },
      payload: { language: "es" },
    });
    expect(profileMutation.statusCode).toBe(403);
    expect(profileMutation.json().error.details.code).toBe("account_removal_pending");

    const generatedMutation = await a.inject({
      method: "POST",
      url: "/api/auth/change-password",
      headers: { cookie },
      payload: { currentPassword: SIGNUP.password, newPassword: "another-pass-9" },
    });
    expect(generatedMutation.statusCode).toBe(403);
    expect(generatedMutation.json().error.details.code).toBe("account_removal_pending");

    // A public password-reset request must not mutate a pending account when
    // its email is supplied without the original session.
    const resetRequest = await a.inject({
      method: "POST",
      url: "/api/auth/request-password-reset",
      payload: { email },
    });
    expect(resetRequest.statusCode).toBe(403);
    expect(resetRequest.json().error.details.code).toBe("account_removal_pending");

    // The app-owned resend wrapper is not the Better Auth catch-all and must
    // still apply the same pending-account identity-mutation boundary.
    const resendRequest = await a.inject({
      method: "POST",
      url: "/api/auth/resend-verification",
      payload: { email },
    });
    expect(resendRequest.statusCode).toBe(403);
    expect(resendRequest.json().error.details.code).toBe("account_removal_pending");

    const session = await a.inject({
      method: "GET",
      url: "/api/auth/get-session",
      headers: { cookie },
    });
    expect(session.statusCode).toBe(200);

    const signout = await a.inject({
      method: "POST",
      url: "/api/auth/sign-out",
      headers: { cookie },
      payload: {},
    });
    expect(signout.statusCode).toBe(200);
  });

  it("binds pending recovery to the initiating signed session, not another session or later sign-in", async () => {
    const a = await getApp();
    const email = "pending-session-expiry@example.com";
    await signUp(a, { email });
    const firstLogin = await signIn(a, email, SIGNUP.password);
    const secondLogin = await signIn(a, email, SIGNUP.password);
    expect(firstLogin.statusCode).toBe(200);
    expect(secondLogin.statusCode).toBe(200);
    const firstCookie = sessionCookie(firstLogin);
    const secondCookie = sessionCookie(secondLogin);
    const firstToken = rawSessionToken(firstCookie);
    const secondToken = rawSessionToken(secondCookie);

    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query(`SELECT id FROM users WHERE email = $1`, [email]);
    const userId = rows[0].id as number;
    const initiatingExpiry = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const otherExpiry = new Date(Date.now() + 10 * 60 * 1000);
    await pool.query(`UPDATE sessions SET expires_at = $2 WHERE token = $1`, [
      firstToken,
      initiatingExpiry,
    ]);
    await pool.query(`UPDATE sessions SET expires_at = $2 WHERE token = $1`, [
      secondToken,
      otherExpiry,
    ]);
    await pool.query(`UPDATE users SET badge_id = 'B-PENDING-SESSION' WHERE id = $1`, [userId]);
    await pool.query(
      `INSERT INTO check_in_logs (user_id, badge_id, check_in_method)
       VALUES ($1, 'B-PENDING-SESSION', 'scan')`,
      [userId],
    );
    await pool.query(
      `INSERT INTO time_logs (user_id, kind, scanned_at)
       VALUES ($1, 'in', now() - interval '5 minutes')`,
      [userId],
    );

    const removal = await a.inject({
      method: "POST",
      url: "/api/me/anonymize",
      headers: { cookie: firstCookie, "idempotency-key": "pending-session-expiry-removal" },
      payload: { confirm: true, reauthenticationPassword: SIGNUP.password },
    });
    expect(removal.statusCode).toBe(202);

    const { rows: pendingRows } = await pool.query(
      `SELECT removal_expires_at FROM users WHERE id = $1`,
      [userId],
    );
    expect(
      Math.abs(new Date(pendingRows[0].removal_expires_at).getTime() - initiatingExpiry.getTime()),
    ).toBeLessThan(1000);

    // Sign-in after the request creates a new session but cannot move the
    // already captured removal deadline forward.
    const laterLogin = await signIn(a, email, SIGNUP.password);
    expect(laterLogin.statusCode).toBe(200);
    const { rows: laterSessionRows } = await pool.query(
      `SELECT expires_at FROM sessions WHERE token = $1`,
      [laterLogin.json().token],
    );
    expect(new Date(laterSessionRows[0].expires_at).getTime()).toBeLessThanOrEqual(
      new Date(pendingRows[0].removal_expires_at).getTime(),
    );
    const { rows: unchangedRows } = await pool.query(
      `SELECT removal_expires_at FROM users WHERE id = $1`,
      [userId],
    );
    expect(new Date(unchangedRows[0].removal_expires_at).getTime()).toBe(
      new Date(pendingRows[0].removal_expires_at).getTime(),
    );
  });
});

describe("#188 return-path continuity", () => {
  it("carries a same-origin `next` from sign-up through to the emailed verify link", async () => {
    const a = await getApp();
    await signUp(a, {
      email: "next-signup@example.com",
      callbackURL: "/verify-email?verified=1&next=%2Fmy-applications%2F5",
    });

    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query(
      `SELECT o.payload FROM notification_outbox o JOIN users u ON u.id = o.user_id
       WHERE u.email = $1 AND o.payload->>'template' = 'auth.verify' ORDER BY o.id DESC LIMIT 1`,
      ["next-signup@example.com"],
    );
    const verifyUrl = new URL(rows[0].payload.vars.verifyUrl as string);
    const callbackURL = verifyUrl.searchParams.get("callback") as string;
    expect(callbackURL).toContain("/verify-email?verified=1&next=%2Fmy-applications%2F5");
  });

  it.each([
    "https://evil.example.com/steal",
    "/\\evil.example.com/steal",
    "/\t/evil.example.com/steal",
  ])("rejects unsafe callback %s", async (unsafeCallback) => {
    const a = await getApp();
    await signUp(a, {
      email: "evil-signup@example.com",
      callbackURL: unsafeCallback,
    });

    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query(
      `SELECT o.payload FROM notification_outbox o JOIN users u ON u.id = o.user_id
       WHERE u.email = $1 AND o.payload->>'template' = 'auth.verify' ORDER BY o.id DESC LIMIT 1`,
      ["evil-signup@example.com"],
    );
    const verifyUrl = new URL(rows[0].payload.vars.verifyUrl as string);
    const callbackURL = verifyUrl.searchParams.get("callback") as string;
    expect(callbackURL).not.toContain("evil.example.com");
    expect(callbackURL).toContain("/verify-email?verified=1");
  });

  it("carries `next` through a resend-verification request too", async () => {
    const a = await getApp();
    await signUp(a, { email: "next-resend@example.com" });

    const resend = await a.inject({
      method: "POST",
      url: "/api/auth/resend-verification",
      payload: {
        email: "next-resend@example.com",
        callbackURL: "/verify-email?verified=1&next=%2Fmy-applications",
      },
    });
    expect(resend.statusCode).toBe(200);

    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query(
      `SELECT o.payload FROM notification_outbox o JOIN users u ON u.id = o.user_id
       WHERE u.email = $1 AND o.payload->>'template' = 'auth.verify' ORDER BY o.id DESC LIMIT 1`,
      ["next-resend@example.com"],
    );
    const verifyUrl = new URL(rows[0].payload.vars.verifyUrl as string);
    expect(verifyUrl.searchParams.get("callback")).toContain(
      "/verify-email?verified=1&next=%2Fmy-applications",
    );
  });

  it("distinguishes an expired token from an invalid one via the redirect's `error` code (H2)", async () => {
    const a = await getApp();
    const callback = "/verify-email?verified=1";

    const invalid = await a.inject({
      method: "POST",
      url: "/api/auth/verify-email/confirm",
      headers: {
        origin: "http://localhost:3001",
        "content-type": "application/x-www-form-urlencoded",
      },
      payload: new URLSearchParams({ token: "not-a-real-token", callback }).toString(),
    });
    expect(invalid.statusCode).toBe(302);
    const invalidLocation = new URL(invalid.headers.location as string, "http://x");
    expect(invalidLocation.searchParams.get("error")).toBe("INVALID_TOKEN");

    // A syntactically valid but expired JWT, signed the same way Better
    // Auth signs its own verification tokens (better-auth/crypto), with a
    // negative TTL so it's already expired.
    const { config } = await import("../../src/config.js");
    const { signJWT } = await import("better-auth/crypto");
    const expiredToken = await signJWT(
      { email: "nobody@example.com" },
      config.BETTER_AUTH_SECRET,
      -60,
    );

    const expired = await a.inject({
      method: "POST",
      url: "/api/auth/verify-email/confirm",
      headers: {
        origin: "http://localhost:3001",
        "content-type": "application/x-www-form-urlencoded",
      },
      payload: new URLSearchParams({ token: expiredToken, callback }).toString(),
    });
    expect(expired.statusCode).toBe(302);
    const expiredLocation = new URL(expired.headers.location as string, "http://x");
    expect(expiredLocation.searchParams.get("error")).toBe("TOKEN_EXPIRED");
  });
});

describe("H3 resend verification rate limit", () => {
  it("enforces 60s cooldown then 3/hour via Valkey with retry-after (H3)", async () => {
    const a = await getApp();
    await signUp(a);

    const first = await a.inject({
      method: "POST",
      url: "/api/auth/resend-verification",
      payload: { email: SIGNUP.email },
    });
    expect(first.statusCode).toBe(200);

    // immediately again -> 60s cooldown hits
    const second = await a.inject({
      method: "POST",
      url: "/api/auth/resend-verification",
      payload: { email: SIGNUP.email },
    });
    expect(second.statusCode).toBe(429);
    expect(second.json().error.code).toBe("too_many_requests");
    const retryAfter = Number(second.headers["retry-after"]);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(60);

    // simulate cooldown expiry twice more, then the hourly cap trips
    const { valkey } = await import("../../src/lib/valkey.js");
    for (let i = 0; i < 2; i += 1) {
      await valkey.del(`identity:verify-resend:cooldown:${SIGNUP.email}`);
      const ok = await a.inject({
        method: "POST",
        url: "/api/auth/resend-verification",
        payload: { email: SIGNUP.email },
      });
      expect(ok.statusCode).toBe(200);
    }
    await valkey.del(`identity:verify-resend:cooldown:${SIGNUP.email}`);
    const fourth = await a.inject({
      method: "POST",
      url: "/api/auth/resend-verification",
      payload: { email: SIGNUP.email },
    });
    expect(fourth.statusCode).toBe(429);
    expect(Number(fourth.headers["retry-after"])).toBeGreaterThan(60);
  });
});

describe("H3 resend verification anti-enumeration", () => {
  it("reports phase timings only past the slow thresholds (H3)", async () => {
    const { slowResendPhases } = await import(
      "../../src/modules/identity/routes/resend-verification.js"
    );
    expect(slowResendPhases(5, 505)).toBeNull();
    expect(slowResendPhases(5, 750)).toBeNull();
    expect(slowResendPhases(5, 751)).toEqual({ rateLimitMs: 5, betterAuthMs: 751, floorMs: 500 });
    expect(slowResendPhases(101, 500)).toEqual({
      rateLimitMs: 101,
      betterAuthMs: 500,
      floorMs: 500,
    });
  });

  it("answers unknown and unverified emails identically and within 50 ms of the 500 ms floor or above (H3)", async () => {
    const a = await getApp();
    await signUp(a);
    const resend = async (email: string) => {
      const started = performance.now();
      const res = await a.inject({
        method: "POST",
        url: "/api/auth/resend-verification",
        payload: { email },
      });
      return { res, ms: performance.now() - started };
    };

    const known = await resend(SIGNUP.email);
    const unknown = await resend("nobody-here@example.com");

    expect(known.res.statusCode).toBe(200);
    expect(unknown.res.statusCode).toBe(200);
    expect(unknown.res.json()).toEqual(known.res.json());
    // Floor is deliberate (timing equalization); a regression that makes the
    // unknown path fast again would reopen account enumeration.
    expect(known.ms).toBeGreaterThanOrEqual(450);
    expect(unknown.ms).toBeGreaterThanOrEqual(450);
  });
});

describe("#538/#559 distributed rate limiting on Better Auth paths", () => {
  it("limits sign-in per account without consuming another account's shared-IP budget (#559)", async () => {
    const a = await getApp();
    await signUp(a);
    await signUp(a, { email: "grace@example.com", name: "Grace" });

    let last: Awaited<ReturnType<typeof signIn>> | undefined;
    for (let i = 0; i < 11; i += 1) {
      last = await signIn(a, SIGNUP.email, "wrong-password-1");
    }
    expect(last?.statusCode).toBe(429);
    const retryAfter = Number(last?.headers["retry-after"]);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(300);

    // Both requests have the same injected client IP. The attacked account's
    // stricter bucket must not lock a different attendee out behind venue NAT.
    const otherAccount = await signIn(a, "grace@example.com", SIGNUP.password);
    expect(otherAccount.statusCode).toBe(200);
  });

  it("shares the per-account sign-in limit across API replicas (#559)", async () => {
    const replicaA = await buildTestApp();
    const replicaB = await buildTestApp();
    try {
      await signUp(replicaA);
      let last: Awaited<ReturnType<typeof signIn>> | undefined;
      for (let i = 0; i < 11; i += 1) {
        last = await signIn(i % 2 === 0 ? replicaA : replicaB, SIGNUP.email, "wrong-password-1");
      }
      expect(last?.statusCode).toBe(429);
      expect(Number(last?.headers["retry-after"])).toBeGreaterThan(0);
    } finally {
      await replicaA.close();
      await replicaB.close();
    }
  });

  it("caps /request-password-reset at 10/hour, shared across two app instances via Valkey (#538 multi-replica)", async () => {
    // Two separate Fastify instances (independent in-memory Better Auth rate
    // limiters if it weren't for the shared Valkey customStorage) stand in
    // for two API replicas behind a load balancer.
    const replicaA = await buildTestApp();
    const replicaB = await buildTestApp();
    try {
      await signUp(replicaA);

      let last: Awaited<ReturnType<typeof replicaA.inject>> | undefined;
      for (let i = 0; i < 11; i += 1) {
        const target = i % 2 === 0 ? replicaA : replicaB;
        last = await target.inject({
          method: "POST",
          url: "/api/auth/request-password-reset",
          payload: { email: SIGNUP.email, redirectTo: "/reset-password" },
        });
      }
      // The 11th request lands on replicaA (i=10, even) but the limit is
      // shared across both instances, so it 429s even though replicaA alone
      // only saw 6 of the 11 requests.
      expect(last?.statusCode).toBe(429);
      expect(Number(last?.headers["retry-after"])).toBeGreaterThan(0);
    } finally {
      await replicaA.close();
      await replicaB.close();
    }
  });
});

describe("Active devices (H28)", () => {
  it("lists the caller's sessions, closes one, then every other", async () => {
    const a = await getApp();
    await signUp(a);
    const here = sessionCookie(await signIn(a, SIGNUP.email, SIGNUP.password));
    const second = sessionCookie(await signIn(a, SIGNUP.email, SIGNUP.password));
    const third = sessionCookie(await signIn(a, SIGNUP.email, SIGNUP.password));

    const list = await a.inject({
      method: "GET",
      url: "/api/auth/list-sessions",
      headers: { cookie: here },
    });
    expect(list.statusCode).toBe(200);
    const sessions = list.json() as { token: string }[];
    expect(sessions).toHaveLength(3);

    const current = await a.inject({
      method: "GET",
      url: "/api/auth/get-session",
      headers: { cookie: here },
    });
    const currentToken = (current.json() as { session: { token: string } }).session.token;
    const other = sessions.find((s) => s.token !== currentToken) as { token: string };
    const revoked = await a.inject({
      method: "POST",
      url: "/api/auth/revoke-session",
      headers: { cookie: here },
      payload: { token: other.token },
    });
    expect(revoked.statusCode).toBe(200);

    const rest = await a.inject({
      method: "POST",
      url: "/api/auth/revoke-other-sessions",
      headers: { cookie: here },
      payload: {},
    });
    expect(rest.statusCode).toBe(200);
    expect(
      (await a.inject({ method: "GET", url: "/api/me", headers: { cookie: here } })).statusCode,
    ).toBe(200);
    for (const cookie of [second, third]) {
      const me = await a.inject({ method: "GET", url: "/api/me", headers: { cookie } });
      expect(me.statusCode).toBe(401);
    }
    const after = await a.inject({
      method: "GET",
      url: "/api/auth/list-sessions",
      headers: { cookie: here },
    });
    expect(after.json()).toHaveLength(1);
  });

  it("lists sessions signed in more than a day ago", async () => {
    const a = await getApp();
    await signUp(a);
    const here = sessionCookie(await signIn(a, SIGNUP.email, SIGNUP.password));
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(`UPDATE sessions SET created_at = now() - interval '3 days'`);

    const list = await a.inject({
      method: "GET",
      url: "/api/auth/list-sessions",
      headers: { cookie: here },
    });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toHaveLength(1);
  });

  it("asks a stale session for the password before signing other devices out", async () => {
    const a = await getApp();
    await signUp(a);
    const here = sessionCookie(await signIn(a, SIGNUP.email, SIGNUP.password));
    const other = sessionCookie(await signIn(a, SIGNUP.email, SIGNUP.password));
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(`UPDATE sessions SET created_at = now() - interval '3 days'`);
    const sessions = (
      await a.inject({ method: "GET", url: "/api/auth/list-sessions", headers: { cookie: here } })
    ).json() as { token: string }[];
    const current = (
      await a.inject({ method: "GET", url: "/api/auth/get-session", headers: { cookie: here } })
    ).json() as { session: { token: string } };
    const target = sessions.find((s) => s.token !== current.session.token) as { token: string };

    const revoke = (payload: Record<string, unknown>, url = "/api/auth/revoke-session") =>
      a.inject({ method: "POST", url, headers: { cookie: here }, payload });

    const missing = await revoke({ token: target.token });
    expect(missing.statusCode).toBe(400);
    expect(missing.json().error.details.code).toBe("session_revoke_reauthentication_required");
    const wrong = await revoke({ token: target.token, password: "not-the-password" });
    expect(wrong.statusCode).toBe(400);
    expect(wrong.json().error.details.code).toBe("session_revoke_reauthentication_invalid");
    const allMissing = await revoke({}, "/api/auth/revoke-other-sessions");
    expect(allMissing.statusCode).toBe(400);
    expect(
      (await a.inject({ method: "GET", url: "/api/me", headers: { cookie: other } })).statusCode,
    ).toBe(200);

    const ok = await revoke({ token: target.token, password: SIGNUP.password });
    expect(ok.statusCode).toBe(200);
    expect(
      (await a.inject({ method: "GET", url: "/api/me", headers: { cookie: other } })).statusCode,
    ).toBe(401);
  });
});
