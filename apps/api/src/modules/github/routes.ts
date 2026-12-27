import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { config } from "../../config.js";
import { pool } from "../../db/pool.js";
import { requireAuth, requireCapability } from "../../lib/capabilities.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { idListQuery, optionalPageQuery } from "../../lib/pagination.js";
import { routeAccessOption } from "../../lib/route-policy.js";
import { sharedCache } from "../../lib/shared-cache.js";
import { AppError, BadRequestError, UnauthorizedError } from "../../runtime/errors.js";
import { enqueueBackfill } from "./backfill-queue.js";
import {
  APP_CALLBACK_URL,
  assertGithubConfigured,
  authorizeUrl,
  exchangeUserCode,
  installUrl,
  RETURN_PATHS,
  type ReturnTo,
  signState,
  verifyState,
  verifyWebhookSignature,
} from "./client.js";
import {
  accountStatus,
  assertActiveMember,
  leaderboard,
  linkRepo,
  linkStatus,
  personActivity,
  projectActivityTotals,
  recordCommits,
  recordPull,
  removeInstallation,
  repoForGithubId,
  saveAccount,
  saveInstallations,
  saveUserAuthorization,
  selectableRepos,
  teamActivity,
  tvPulse,
  unlinkAccount,
  unlinkRepo,
} from "./service.js";

const params = z.object({ id: z.coerce.number().int().positive() });
const member = {
  ...routeAccessOption({ kind: "authenticated" }),
  preHandler: [requireAuth, idempotencyGuard],
};
/** The GitHub account link is global data, writable in any edition. */
const memberGlobal = {
  ...routeAccessOption({ kind: "authenticated", edition: "global" }),
  preHandler: [requireAuth, idempotencyGuard],
};

interface WebhookPayload {
  action?: string;
  installation: { id: number };
  repository?: { id: number };
  commits?: { id: string; author?: { username?: string } | null; timestamp: string }[];
  pull_request?: {
    number: number;
    state: "open" | "closed";
    user?: { login: string } | null;
    created_at: string;
    merged_at: string | null;
  };
}

function actor(userId: number | null | undefined): number {
  if (userId == null) throw new UnauthorizedError();
  return userId;
}

export function registerGithubRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    "/api/me/projects/:id/github",
    {
      ...member,
      preHandler: requireAuth,
      schema: {
        params,
        summary: "Read a project's GitHub link",
        description:
          "Whether the GitHub App is configured and which repository the project links, for active team members only.",
      },
    },
    async (q) => {
      await assertActiveMember(actor(q.userId), q.params.id);
      return { configured: config.githubConfigured, link: await linkStatus(q.params.id) };
    },
  );

  r.post(
    "/api/me/projects/:id/github/install",
    {
      ...member,
      schema: {
        params,
        body: z
          .object({ authorize: z.boolean().optional(), app: z.boolean().optional() })
          .optional(),
        summary: "Start linking a GitHub repository",
        description:
          "Returns the GitHub App installation URL, bound by a signed 15-minute state to this member and project. GitHub redirects back to /api/github/callback, which proves the installation belongs to the member's GitHub account. With authorize=true it returns the account authorization URL instead, which always redirects back and finds installations the App already has, since GitHub shows no redirect when the App is already installed. With app=true the callback hands the result to the mobile app (POST /api/me/github/complete) instead of finishing in the browser.",
      },
    },
    async (q) => {
      assertGithubConfigured();
      const userId = actor(q.userId);
      await assertActiveMember(userId, q.params.id);
      const state = signState(userId, q.params.id, q.body?.app);
      return { url: q.body?.authorize ? authorizeUrl(state) : installUrl(state) };
    },
  );

  async function completeLink(
    userId: number,
    query: { code: string; state: string; installation_id?: number },
  ): Promise<
    | { kind: "install"; url: string }
    | { kind: "profile"; returnTo: ReturnTo }
    | { kind: "select"; repoId: number }
  > {
    assertGithubConfigured();
    const state = verifyState(query.state);
    if (state.userId !== userId) throw new BadRequestError("Invalid GitHub link state");
    const account = await exchangeUserCode(query.code);
    if (state.repoId == null) {
      await saveAccount(userId, account);
      await saveInstallations(userId, account.installationIds);
      return { kind: "profile", returnTo: state.returnTo };
    }
    await assertActiveMember(userId, state.repoId);
    if (query.installation_id == null) {
      // Reuse installations the App already has, else install it.
      if (account.installationIds.length === 0)
        return { kind: "install", url: installUrl(signState(userId, state.repoId, state.app)) };
      await saveAccount(userId, account);
      await saveInstallations(userId, account.installationIds);
      return { kind: "select", repoId: state.repoId };
    }
    await saveUserAuthorization(userId, account, query.installation_id);
    return { kind: "select", repoId: state.repoId };
  }

  r.get(
    "/api/github/callback",
    {
      ...routeAccessOption({ kind: "authenticated" }),
      // H18: an expired session logs in again and resumes this exact callback.
      preHandler: [
        async (req, reply) => {
          // A flow started in the mobile app has no browser session: the app finishes it under its
          // own.
          try {
            const { state } = req.query as { state?: string };
            if (state && verifyState(state).app) {
              const search = (req.raw.url ?? "").split("?")[1] ?? "";
              return reply.redirect(`${APP_CALLBACK_URL}?${search}`);
            }
          } catch {
            // The signed-in flow below reports an invalid or expired state.
          }
          if (req.userId == null) {
            return reply.redirect(
              `${config.WEB_URL}/login?next=${encodeURIComponent(req.raw.url ?? "/")}`,
            );
          }
        },
        requireAuth,
      ],
      schema: {
        querystring: z.object({
          installation_id: z.coerce.number().int().positive().optional(),
          code: z.string().min(1).optional(),
          error: z.string().optional(),
          state: z.string().min(1),
        }),
        summary: "GitHub App installation callback",
        description:
          "Verifies the signed state against the signed-in member, exchanges the OAuth code to learn the GitHub account, requires that account to own the installation, then redirects to the project page. An account-only link returns to the page it started from with `github=linked`, `github=cancelled` (authorization declined) or `github=failed`. Without a session it redirects to the login page, which returns here afterwards. A flow started in the mobile app redirects to the app's URL scheme instead, untouched.",
      },
    },
    async (q, reply) => {
      const userId = actor(q.userId);
      const state = verifyState(q.query.state);
      if (state.userId !== userId) throw new BadRequestError("Invalid GitHub link state");
      const back = (result: "linked" | "cancelled" | "failed") =>
        reply.redirect(`${config.WEB_URL}${RETURN_PATHS[state.returnTo]}&github=${result}`);
      const { code } = q.query;
      if (!code) {
        if (state.repoId == null) return back("cancelled");
        return reply.redirect(`${config.WEB_URL}/my-project/${state.repoId}`);
      }
      const outcome = await businessFailureAsNull(q.log, state, () =>
        completeLink(userId, { ...q.query, code }),
      );
      if (!outcome) return back("failed");
      if (outcome.kind === "install") return reply.redirect(outcome.url);
      if (outcome.kind === "profile") return back("linked");
      return reply.redirect(`${config.WEB_URL}/my-project/${outcome.repoId}?github=select`);
    },
  );

  r.post(
    "/api/me/github/complete",
    {
      ...memberGlobal,
      schema: {
        body: z.object({
          code: z.string().min(1),
          state: z.string().min(1),
          installationId: z.number().int().positive().optional(),
        }),
        summary: "Finish a GitHub link started in the mobile app",
        description:
          "Takes the code, state and installation id GitHub returned to the app and completes the link for the signed-in member; the signed state must belong to them. Returns kind `select` with the project id once its repositories can be chosen, `profile` for an account-only link, or `install` with a GitHub URL to open when the App still has to be installed.",
      },
    },
    async (q) => {
      const outcome = await completeLink(actor(q.userId), {
        code: q.body.code,
        state: q.body.state,
        installation_id: q.body.installationId,
      });
      return outcome;
    },
  );

  r.get(
    "/api/me/github",
    {
      ...routeAccessOption({ kind: "authenticated" }),
      preHandler: requireAuth,
      schema: {
        summary: "Read my linked GitHub account",
        description:
          "Whether the GitHub App is configured and the GitHub login linked to the account.",
      },
    },
    async (q) => ({
      configured: config.githubConfigured,
      login: (await accountStatus(actor(q.userId)))?.login ?? null,
    }),
  );

  r.post(
    "/api/me/github/authorize",
    {
      ...memberGlobal,
      schema: {
        body: z
          .object({
            app: z.boolean().optional(),
            selectAccount: z.boolean().optional(),
            returnTo: z.enum(Object.keys(RETURN_PATHS) as [ReturnTo, ...ReturnTo[]]).optional(),
          })
          .optional(),
        summary: "Start linking my GitHub account",
        description:
          "Returns the GitHub authorization URL, bound by a signed 15-minute state to the member. The callback stores the GitHub login so commits and pull requests are attributed to the member; linking again replaces the previous login. `selectAccount: true` asks GitHub to let the member pick another account; `returnTo` names the web page the callback returns to (default `account`).",
      },
    },
    async (q) => {
      assertGithubConfigured();
      const state = signState(actor(q.userId), null, q.body?.app, q.body?.returnTo);
      return { url: authorizeUrl(state, q.body?.selectAccount) };
    },
  );

  r.delete(
    "/api/me/github",
    {
      ...memberGlobal,
      schema: {
        summary: "Unlink my GitHub account",
        description:
          "Removes the linked GitHub login and the installations verified with it. Not audited: it is their own account (H53).",
      },
    },
    async (q) => {
      await unlinkAccount(actor(q.userId));
      return { ok: true };
    },
  );

  r.get(
    "/api/me/projects/:id/github/repos",
    {
      ...member,
      preHandler: requireAuth,
      schema: {
        params,
        summary: "List linkable GitHub repositories",
        description:
          "Repositories, private ones included, that the member granted the GitHub App access to. `partial` is true when an installation could not be listed; if none yields a repository the failure is returned instead.",
      },
    },
    async (q) => {
      assertGithubConfigured();
      const userId = actor(q.userId);
      await assertActiveMember(userId, q.params.id);
      return selectableRepos(userId);
    },
  );

  r.put(
    "/api/me/projects/:id/github/repo",
    {
      ...member,
      schema: {
        params,
        body: z.object({ githubRepoId: z.number().int().positive() }),
        summary: "Link a GitHub repository to a project",
        description:
          "Links one repository the member granted the App access to. Fills the project's GitHub URL when empty, audits the change and queues a retried job that seeds commits and pull requests. Switching repository drops the previous one's tracked activity. A repository can belong to one project.",
      },
    },
    async (q) => {
      assertGithubConfigured();
      const userId = actor(q.userId);
      await assertActiveMember(userId, q.params.id);
      const link = await linkRepo(userId, q.params.id, q.body.githubRepoId);
      await enqueueBackfill(q.params.id);
      return { fullName: link.fullName, isPrivate: link.isPrivate };
    },
  );

  r.delete(
    "/api/me/projects/:id/github",
    {
      ...member,
      schema: {
        params,
        summary: "Unlink a project's GitHub repository",
        description: "Removes the link and the commits and pull requests tracked for it; audited.",
      },
    },
    async (q) => {
      const userId = actor(q.userId);
      await assertActiveMember(userId, q.params.id);
      await unlinkRepo(userId, q.params.id);
      return { ok: true };
    },
  );

  const projectsRead = {
    ...routeAccessOption({ kind: "capability", capability: CAPABILITIES.PROJECTS_READ }),
    preHandler: requireCapability(CAPABILITIES.PROJECTS_READ),
  };

  r.get(
    "/api/projects/github-activity",
    {
      ...projectsRead,
      schema: {
        querystring: z.object({ ...optionalPageQuery, repoIds: idListQuery }),
        summary: "Read every team's GitHub activity",
        description:
          "Commits, pull requests and merged pull requests inside the activity window for each project of the viewed edition with a linked repository, ordered by project id. Optional `repoIds` (comma-separated project ids) restricts the result to those projects. Without `limit` every team is returned; with `limit` (1..200) and `offset` the response is one page plus `total`.",
      },
    },
    async (req) => teamActivity(req.query, req.query.repoIds),
  );

  r.get(
    "/api/projects/:id/github-activity",
    {
      ...projectsRead,
      schema: {
        params,
        summary: "Read a team's GitHub activity per person",
        description:
          "Commits, pull requests and merged pull requests inside the activity window for each GitHub author of the project plus the project totals; authors with a linked hackOS account show their member name.",
      },
    },
    async (q) => ({
      people: await personActivity(q.params.id),
      totals: await projectActivityTotals(q.params.id),
    }),
  );

  r.get(
    "/api/tv/github",
    {
      ...routeAccessOption({ kind: "public", anonymousCategory: "public-tv" }),
      schema: {
        summary: "Read the GitHub activity ranking",
        description:
          "Projects and people ranked by commits inside the hacking window; every row carries an `id` (names are not unique) and also its pull requests and how many were merged. Each project also carries its commits per hour for the last 12 hours and the change against the hour before. Challenges carry their projects, commits and the same trend. A person's `name` is what their public profile shares (the surname only if it shares it) and otherwise their GitHub username; hidden names never leave the API. No photos. Shared cache, 15 s.",
      },
    },
    () => sharedCache("tv", "github", 15, leaderboard),
  );

  r.get(
    "/api/tv/pulse",
    {
      ...routeAccessOption({ kind: "public", anonymousCategory: "public-tv" }),
      schema: {
        summary: "Read the GitHub activity pulse",
        description:
          "Commit, pull-request, merged and active-team totals of the activity window, plus 24 buckets across it (the last 24 hours in hourly buckets when the window is open) and `current`, the index of the bucket containing now (null outside the window), for the TV. Commits without a GitHub author count. Counts only: no names, emails, SHAs or repository URLs. Shared cache, 15 s.",
      },
    },
    () => sharedCache("tv", "pulse", 15, tvPulse),
  );
}

/** Null when an account-only link failed with a business error. */
async function businessFailureAsNull<T>(
  log: { warn: (obj: unknown, msg: string) => void },
  state: { repoId?: number | null },
  link: () => Promise<T>,
): Promise<T | null> {
  try {
    return await link();
  } catch (err) {
    if (state.repoId != null || !(err instanceof AppError)) throw err;
    log.warn({ err }, "GitHub account link failed");
    return null;
  }
}

/** This scope keeps the raw body for signature verification. */
export async function registerGithubWebhook(app: FastifyInstance) {
  await app.register(async (scoped) => {
    scoped.addContentTypeParser("application/json", { parseAs: "buffer" }, (_req, body, done) =>
      done(null, body),
    );
    scoped.post(
      "/api/github/webhook",
      {
        ...routeAccessOption({
          kind: "token",
          policy: "github-webhook-signature",
          edition: "global",
        }),
        schema: {
          summary: "GitHub App webhook",
          description:
            "Receives push, pull_request and installation events. The X-Hub-Signature-256 HMAC over the raw body is the only credential; events for repositories that are not linked are ignored.",
        },
      },
      async (req, reply) => {
        const raw = req.body as Buffer;
        if (!verifyWebhookSignature(raw, req.headers["x-hub-signature-256"] as string | undefined))
          throw new UnauthorizedError("Invalid webhook signature");
        await handleWebhookEvent(
          req.headers["x-github-event"],
          JSON.parse(raw.toString("utf8")) as WebhookPayload,
        );
        return reply.code(202).send({ ok: true });
      },
    );
  });
}

async function handleWebhookEvent(
  event: string | string[] | undefined,
  payload: WebhookPayload,
): Promise<void> {
  if (event === "installation") {
    if (payload.action === "deleted") await removeInstallation(Number(payload.installation.id));
    return;
  }
  if (event !== "push" && event !== "pull_request") return;
  const repoId = await repoForGithubId(Number(payload.repository?.id));
  if (repoId == null) return;
  if (event === "push") {
    await recordCommits(
      pool,
      repoId,
      (payload.commits ?? []).map((c) => ({
        sha: c.id,
        login: c.author?.username ?? null,
        at: c.timestamp,
      })),
    );
    return;
  }
  const pr = payload.pull_request;
  if (!pr) return;
  await recordPull(pool, repoId, {
    number: pr.number,
    login: pr.user?.login ?? null,
    state: pr.state,
    mergedAt: pr.merged_at,
    openedAt: pr.created_at,
  });
}
