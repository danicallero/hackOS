import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { TvPulse, TvPulseBucket } from "@hackos/shared/tv-pulse";
import type { PoolClient } from "pg";
import { pool, withTransaction } from "../../db/pool.js";
import { audit, auditMany } from "../../lib/audit.js";
import { ConflictError, ForbiddenError, NotFoundError } from "../../lib/errors.js";
import { type OptionalPage, pageClause } from "../../lib/pagination.js";
import { runWithRequestContext } from "../../lib/request-context.js";
import {
  type GithubCommit,
  type GithubPull,
  listCommits,
  listInstallationRepos,
  listPulls,
} from "./client.js";

export async function assertActiveMember(userId: number, repoId: number): Promise<void> {
  const { rowCount } = await pool.query(
    `SELECT 1 FROM submissions WHERE repo_id = $1 AND user_id = $2 AND status = 'active'`,
    [repoId, userId],
  );
  if (!rowCount) throw new ForbiddenError("Only project members can manage the GitHub link");
}

/**
 * Hacking window when set, else the event window; either end may be open.
 * Event settings describe the current edition; another viewed edition uses
 * its own dates from `editions`.
 */
export async function activityWindow(): Promise<{ from: string | null; to: string | null }> {
  const { rows } = await pool.query(
    `SELECT COALESCE(hacking_starts_at, event_starts_at) AS "from",
            COALESCE(hacking_ends_at, event_ends_at) AS "to"
       FROM event_config WHERE id = 1 AND event_key = current_edition()
     UNION ALL
     SELECT starts_at, ends_at FROM editions
      WHERE event_key = current_edition()
        AND event_key IS DISTINCT FROM (SELECT event_key FROM event_config WHERE id = 1)`,
  );
  return {
    from: rows[0]?.from ? new Date(rows[0].from).toISOString() : null,
    to: rows[0]?.to ? new Date(rows[0].to).toISOString() : null,
  };
}

export async function linkStatus(repoId: number) {
  const { rows } = await pool.query(
    `SELECT full_name AS "fullName", is_private AS "isPrivate" FROM github_repo_links WHERE repo_id = $1`,
    [repoId],
  );
  return rows[0] ?? null;
}

/**
 * Binds a GitHub account to `userId`, taking it from whoever held it. Only
 * taking it from someone else is audited (H53): linking one's own account is not.
 */
async function linkAccountInTransaction(
  client: PoolClient,
  userId: number,
  account: { githubId: number; login: string },
): Promise<void> {
  const { rows: displaced } = await client.query<{ user_id: number; login: string }>(
    `DELETE FROM github_accounts WHERE github_id = $1 AND user_id <> $2 RETURNING user_id, login`,
    [account.githubId, userId],
  );
  for (const previous of displaced) {
    await client.query(`DELETE FROM github_user_installations WHERE user_id = $1`, [
      previous.user_id,
    ]);
    await audit(client, {
      actorId: userId,
      entityType: "github_account",
      entityId: previous.user_id,
      action: "unlink",
      before: { login: previous.login },
    });
  }
  await client.query(
    `INSERT INTO github_accounts (user_id, github_id, login) VALUES ($1, $2, $3)
     ON CONFLICT (user_id) DO UPDATE SET github_id = EXCLUDED.github_id, login = EXCLUDED.login`,
    [userId, account.githubId, account.login],
  );
}

export async function saveUserAuthorization(
  userId: number,
  account: { githubId: number; login: string; installationIds: number[] },
  installationId: number,
): Promise<void> {
  if (!account.installationIds.includes(installationId))
    throw new ForbiddenError("This GitHub installation does not belong to your account");
  await withTransaction(async (client) => {
    await linkAccountInTransaction(client, userId, account);
    await client.query(
      `INSERT INTO github_user_installations (user_id, installation_id) VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [userId, installationId],
    );
  });
}

export async function saveAccount(
  userId: number,
  account: { githubId: number; login: string },
): Promise<void> {
  await withTransaction((client) => linkAccountInTransaction(client, userId, account));
}

/** Installations GitHub says the member can reach, so repos can be chosen without another redirect. */
export async function saveInstallations(userId: number, installationIds: number[]): Promise<void> {
  if (installationIds.length === 0) return;
  await pool.query(
    `INSERT INTO github_user_installations (user_id, installation_id)
     SELECT $1, unnest($2::bigint[])
     ON CONFLICT DO NOTHING`,
    [userId, installationIds],
  );
}

export async function accountStatus(userId: number) {
  const { rows } = await pool.query(`SELECT login FROM github_accounts WHERE user_id = $1`, [
    userId,
  ]);
  return rows[0] ?? null;
}

export async function unlinkAccount(userId: number): Promise<void> {
  await withTransaction(async (client) => {
    const { rows } = await client.query(
      `DELETE FROM github_accounts WHERE user_id = $1 RETURNING login`,
      [userId],
    );
    if (!rows[0]) throw new NotFoundError("No GitHub account is linked");
    await client.query(`DELETE FROM github_user_installations WHERE user_id = $1`, [userId]);
  });
}

export async function installationsOf(userId: number): Promise<number[]> {
  const { rows } = await pool.query(
    `SELECT installation_id FROM github_user_installations WHERE user_id = $1`,
    [userId],
  );
  return rows.map((row) => Number(row.installation_id));
}

/** Repositories of every installation that answered; `failure` is set when one did not. */
async function installationRepos(userId: number) {
  const repos: { installationId: number; id: number; fullName: string; isPrivate: boolean }[] = [];
  let failure: unknown = null;
  for (const installationId of await installationsOf(userId)) {
    try {
      for (const repo of await listInstallationRepos(installationId))
        repos.push({
          installationId,
          id: repo.id,
          fullName: repo.full_name,
          isPrivate: repo.private,
        });
    } catch (err) {
      console.error(`[github] listing installation ${installationId} failed`, err);
      failure = err;
    }
  }
  return { repos, failure };
}

export async function selectableRepos(userId: number) {
  const { repos, failure } = await installationRepos(userId);
  // Every installation failing is an error to show, not an empty list.
  if (failure && repos.length === 0) throw failure;
  return { repos, partial: failure !== null };
}

/** H20/H21: a submitted project is frozen, so its repository changes only after withdrawal or staff return. */
async function assertNotFrozen(client: PoolClient, repoId: number): Promise<void> {
  const { rows } = await client.query(
    `SELECT submission_status FROM repos WHERE id = $1 FOR UPDATE`,
    [repoId],
  );
  if (rows[0]?.submission_status === "submitted")
    throw new ConflictError("Withdraw the submission to edit the project", {
      code: ERROR_REASONS.PROJECT_FROZEN,
    });
}

export async function linkRepo(userId: number, repoId: number, githubRepoId: number) {
  const { repos, failure } = await installationRepos(userId);
  const choice = repos.find((repo) => repo.id === githubRepoId);
  if (!choice && failure) throw failure;
  if (!choice)
    throw new NotFoundError("Repository not available in your GitHub installations", {
      code: ERROR_REASONS.GITHUB_REPO_NOT_AVAILABLE,
    });
  await withTransaction(async (client) => {
    await assertNotFrozen(client, repoId);
    const taken = await client.query(
      `SELECT repo_id FROM github_repo_links WHERE github_repo_id = $1 AND repo_id <> $2`,
      [githubRepoId, repoId],
    );
    if (taken.rowCount)
      throw new ConflictError("This repository is already linked to a project", {
        code: ERROR_REASONS.GITHUB_REPO_ALREADY_LINKED,
      });
    const { rows: previous } = await client.query(
      `SELECT full_name, github_repo_id FROM github_repo_links WHERE repo_id = $1`,
      [repoId],
    );
    await client.query(
      `INSERT INTO github_repo_links (repo_id, installation_id, github_repo_id, full_name, is_private, linked_by)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (repo_id) DO UPDATE SET installation_id = EXCLUDED.installation_id,
         github_repo_id = EXCLUDED.github_repo_id, full_name = EXCLUDED.full_name,
         is_private = EXCLUDED.is_private, linked_by = EXCLUDED.linked_by`,
      [repoId, choice.installationId, githubRepoId, choice.fullName, choice.isPrivate, userId],
    );
    // Tracked activity belongs to one repository.
    if (previous[0] && Number(previous[0].github_repo_id) !== githubRepoId)
      await deleteActivity(client, repoId);
    // The project's URL follows its link: filled when empty, and replaced when it was
    // the previous link's address. A URL a person typed for another place is kept.
    await client.query(
      `UPDATE repos SET github_url = $2
        WHERE id = $1
          AND (github_url IS NULL OR github_url = ''
               OR ($3::text IS NOT NULL AND github_url = 'https://github.com/' || $3))`,
      [repoId, `https://github.com/${choice.fullName}`, previous[0]?.full_name ?? null],
    );
    await audit(client, {
      actorId: userId,
      entityType: "project_github_link",
      entityId: repoId,
      action: "link",
      after: { fullName: choice.fullName, isPrivate: choice.isPrivate },
    });
  });
  return {
    fullName: choice.fullName,
    isPrivate: choice.isPrivate,
    installationId: choice.installationId,
  };
}

async function deleteActivity(client: PoolClient, repoId: number): Promise<void> {
  await client.query(`DELETE FROM github_commits WHERE repo_id = $1`, [repoId]);
  await client.query(`DELETE FROM github_pull_requests WHERE repo_id = $1`, [repoId]);
}

/**
 * Removes a project's link, audited (H53). A closed edition keeps its project
 * and activity as they were; a submitted project keeps its URL (H20).
 */
async function removeLinkInTransaction(
  client: PoolClient,
  repoId: number,
  options: { actorId: number | null; keepUrl?: boolean; keepActivity?: boolean },
): Promise<boolean> {
  const { rows } = await client.query(
    `DELETE FROM github_repo_links WHERE repo_id = $1 RETURNING full_name`,
    [repoId],
  );
  if (!rows[0]) return false;
  if (!options.keepUrl)
    await client.query(
      `UPDATE repos SET github_url = NULL
        WHERE id = $1 AND github_url = 'https://github.com/' || $2::text`,
      [repoId, rows[0].full_name],
    );
  if (!options.keepActivity) await deleteActivity(client, repoId);
  await audit(client, {
    actorId: options.actorId,
    entityType: "project_github_link",
    entityId: repoId,
    action: "unlink",
    before: { fullName: rows[0].full_name },
    ...(options.actorId === null ? { source: "system" as const } : {}),
  });
  return true;
}

export async function unlinkRepo(userId: number, repoId: number): Promise<void> {
  await withTransaction(async (client) => {
    await assertNotFrozen(client, repoId);
    if (!(await removeLinkInTransaction(client, repoId, { actorId: userId })))
      throw new NotFoundError("No GitHub repository is linked");
  });
}

export async function recordCommits(
  db: Pick<PoolClient, "query">,
  repoId: number,
  commits: GithubCommit[],
): Promise<void> {
  if (commits.length === 0) return;
  await db.query(
    `INSERT INTO github_commits (repo_id, sha, author_login, committed_at)
     SELECT $1::int, t.sha, t.login, t.at
       FROM unnest($2::text[], $3::text[], $4::timestamptz[]) WITH ORDINALITY AS t(sha, login, at, ord)
      ORDER BY t.ord
     ON CONFLICT (repo_id, sha) DO NOTHING`,
    [
      repoId,
      commits.map((commit) => commit.sha),
      commits.map((commit) => commit.login),
      commits.map((commit) => commit.at),
    ],
  );
}

export async function recordPulls(
  db: Pick<PoolClient, "query">,
  repoId: number,
  pulls: GithubPull[],
): Promise<void> {
  if (!pulls.length) return;
  const byNumber = new Map<number, GithubPull>();
  for (const pull of pulls) {
    const first = byNumber.get(pull.number);
    byNumber.set(pull.number, first ? { ...pull, openedAt: first.openedAt } : pull);
  }
  const distinct = [...byNumber.values()];
  await db.query(
    `INSERT INTO github_pull_requests (repo_id, number, author_login, state, merged_at, opened_at)
     SELECT $1, number, login, state, merged_at, opened_at
       FROM unnest($2::int[], $3::text[], $4::text[], $5::timestamptz[], $6::timestamptz[])
         AS p(number, login, state, merged_at, opened_at)
     ON CONFLICT (repo_id, number) DO UPDATE SET state = EXCLUDED.state,
       merged_at = EXCLUDED.merged_at, author_login = EXCLUDED.author_login`,
    [
      repoId,
      distinct.map((p) => p.number),
      distinct.map((p) => p.login),
      distinct.map((p) => p.state),
      distinct.map((p) => p.mergedAt),
      distinct.map((p) => p.openedAt),
    ],
  );
}

export async function recordPull(db: Pick<PoolClient, "query">, repoId: number, pull: GithubPull) {
  await recordPulls(db, repoId, [pull]);
}

/** Seeds history from before the link; the webhook keeps it current afterwards. */
export async function backfill(repoId: number): Promise<void> {
  const { rows } = await pool.query(
    `SELECT l.installation_id, l.github_repo_id, l.full_name, r.event_key
       FROM github_repo_links l JOIN repos r ON r.id = l.repo_id
      WHERE l.repo_id = $1`,
    [repoId],
  );
  const link = rows[0];
  if (!link) return;
  // The project's own edition decides the window (this runs outside a request).
  const { from } = await runWithRequestContext({ edition: link.event_key }, activityWindow);
  const installationId = Number(link.installation_id);
  const [commits, pulls] = await Promise.all([
    listCommits(installationId, link.full_name, from),
    listPulls(installationId, link.full_name),
  ]);
  await withTransaction(async (client) => {
    // Same lock order as linkRepo; the link may have changed while fetching.
    await client.query(`SELECT 1 FROM repos WHERE id = $1 FOR KEY SHARE`, [repoId]);
    const current = await client.query(
      `SELECT 1 FROM github_repo_links WHERE repo_id = $1 AND github_repo_id = $2`,
      [repoId, link.github_repo_id],
    );
    if (!current.rowCount) return;
    await recordCommits(client, repoId, commits);
    await recordPulls(client, repoId, pulls);
  });
}

export async function repoForGithubId(githubRepoId: number): Promise<number | null> {
  const { rows } = await pool.query(
    `SELECT repo_id FROM github_repo_links WHERE github_repo_id = $1`,
    [githubRepoId],
  );
  return rows[0] ? Number(rows[0].repo_id) : null;
}

/** The App was uninstalled: its links and the installation go in one transaction. */
export async function removeInstallation(installationId: number): Promise<void> {
  await withTransaction(async (client) => {
    const { rows } = await client.query<{ repo_id: number; submitted: boolean; closed: boolean }>(
      `SELECT l.repo_id, r.submission_status = 'submitted' AS submitted,
              e.status = 'closed' AS closed
         FROM github_repo_links l
         JOIN repos r ON r.id = l.repo_id
         JOIN editions e ON e.event_key = r.event_key
        WHERE l.installation_id = $1
        ORDER BY l.repo_id
          FOR UPDATE OF r`,
      [installationId],
    );
    if (rows.length > 0) {
      const { rows: removed } = await client.query<{ repo_id: number; full_name: string }>(
        `DELETE FROM github_repo_links WHERE repo_id = ANY($1::int[]) RETURNING repo_id, full_name`,
        [rows.map((row) => row.repo_id)],
      );
      const flags = new Map(rows.map((row) => [Number(row.repo_id), row]));
      const clearUrl = removed.filter((link) => {
        const flag = flags.get(Number(link.repo_id));
        return flag && !flag.submitted && !flag.closed;
      });
      if (clearUrl.length > 0)
        await client.query(
          `UPDATE repos r SET github_url = NULL
             FROM unnest($1::int[], $2::text[]) AS l(repo_id, full_name)
            WHERE r.id = l.repo_id AND r.github_url = 'https://github.com/' || l.full_name`,
          [clearUrl.map((l) => l.repo_id), clearUrl.map((l) => l.full_name)],
        );
      const clearActivity = removed
        .filter((link) => !flags.get(Number(link.repo_id))?.closed)
        .map((link) => link.repo_id);
      if (clearActivity.length > 0) {
        await client.query(`DELETE FROM github_commits WHERE repo_id = ANY($1::int[])`, [
          clearActivity,
        ]);
        await client.query(`DELETE FROM github_pull_requests WHERE repo_id = ANY($1::int[])`, [
          clearActivity,
        ]);
      }
      await auditMany(
        client,
        removed.map((link) => ({
          actorId: null,
          entityType: "project_github_link",
          entityId: link.repo_id,
          action: "unlink",
          before: { fullName: link.full_name },
          source: "system" as const,
        })),
      );
    }
    await client.query(`DELETE FROM github_user_installations WHERE installation_id = $1`, [
      installationId,
    ]);
  });
}

const TOP = 10;

export interface LeaderboardRow {
  name: string;
  commits: number;
  pullRequests: number;
  merged: number;
}

export interface ProjectLeaderboardRow extends LeaderboardRow {
  /** Commits per hour for the last TREND_HOURS hours, oldest first. */
  series: number[];
  /** Commits in the last hour minus the hour before: the "price change" on the TV board. */
  delta: number;
}

export interface ChallengeLeaderboardRow {
  id: number;
  title: string;
  projects: number;
  commits: number;
  pullRequests: number;
  series: number[];
  delta: number;
}

const TREND_HOURS = 12;
const TOP_CHALLENGES = 8;

const hourlyChange = (line: number[]) => (line.at(-1) ?? 0) - (line.at(-2) ?? 0);

/**
 * Projects and people ranked by commits inside the activity window, each row
 * carrying its pull requests and merged pull requests too, so one row tells
 * the whole story of that project or person.
 */
export async function leaderboard() {
  const { from, to } = await activityWindow();
  const window = [from, to];
  const inWindow = (column: string) =>
    `($1::timestamptz IS NULL OR ${column} >= $1) AND ($2::timestamptz IS NULL OR ${column} <= $2)`;
  const scope = "r.is_test_account = false AND r.event_key = current_edition()";
  const [projects, people] = await Promise.all([
    pool.query(
      `WITH c AS (
         SELECT r.id, r.name, count(*)::int AS commits
           FROM github_commits c JOIN repos r ON r.id = c.repo_id
          WHERE ${scope} AND ${inWindow("c.committed_at")} GROUP BY r.id, r.name
       ), p AS (
         SELECT r.id, r.name, count(*)::int AS prs, count(p.merged_at)::int AS merged
           FROM github_pull_requests p JOIN repos r ON r.id = p.repo_id
          WHERE ${scope} AND ${inWindow("p.opened_at")} GROUP BY r.id, r.name
       )
       SELECT COALESCE(c.name, p.name) AS name, COALESCE(c.commits, 0) AS commits,
              COALESCE(p.prs, 0) AS "pullRequests", COALESCE(p.merged, 0) AS merged
         FROM c FULL JOIN p ON p.id = c.id
        ORDER BY commits DESC, "pullRequests" DESC, name LIMIT ${TOP}`,
      window,
    ),
    pool.query(
      `WITH c AS (
         SELECT lower(c.author_login) AS k, max(c.author_login) AS login, count(*)::int AS commits
           FROM github_commits c JOIN repos r ON r.id = c.repo_id
          WHERE ${scope} AND c.author_login IS NOT NULL AND ${inWindow("c.committed_at")}
          GROUP BY lower(c.author_login)
       ), p AS (
         SELECT lower(p.author_login) AS k, max(p.author_login) AS login, count(*)::int AS prs, count(p.merged_at)::int AS merged
           FROM github_pull_requests p JOIN repos r ON r.id = p.repo_id
          WHERE ${scope} AND p.author_login IS NOT NULL AND ${inWindow("p.opened_at")}
          GROUP BY lower(p.author_login)
       ), j AS (
         SELECT COALESCE(c.k, p.k) AS k, COALESCE(c.login, p.login) AS login, COALESCE(c.commits, 0) AS commits,
                COALESCE(p.prs, 0) AS prs, COALESCE(p.merged, 0) AS merged
           FROM c FULL JOIN p ON p.k = c.k
       )
       SELECT COALESCE(NULLIF(trim(concat_ws(' ', u.name, u.surname)), ''), j.login) AS name,
              j.commits, j.prs AS "pullRequests", j.merged
         FROM j LEFT JOIN github_accounts ga ON lower(ga.login) = j.k
         LEFT JOIN users u ON u.id = ga.user_id
        ORDER BY j.commits DESC, j.prs DESC, name LIMIT ${TOP}`,
      window,
    ),
  ]);
  const names = (projects.rows as LeaderboardRow[]).map((row) => row.name);
  const trend = await pool.query(
    `SELECT r.name, (${TREND_HOURS} - 1 - floor(extract(epoch FROM (now() - c.committed_at)) / 3600))::int AS slot,
            count(*)::int AS commits
       FROM github_commits c JOIN repos r ON r.id = c.repo_id
      WHERE ${scope} AND r.name = ANY($1::text[])
        AND c.committed_at > now() - interval '${TREND_HOURS} hours' AND c.committed_at <= now()
      GROUP BY r.name, slot`,
    [names],
  );
  const series = new Map<string, number[]>();
  for (const row of trend.rows as { name: string; slot: number; commits: number }[]) {
    const line = series.get(row.name) ?? new Array<number>(TREND_HOURS).fill(0);
    line[row.slot] = row.commits;
    series.set(row.name, line);
  }
  const challengeScope =
    "ch.mandatory = false AND ch.is_test_account = false AND ch.event_key = current_edition() AND r.is_test_account = false AND r.event_key = current_edition()";
  const challengeRows = await pool.query(
    `SELECT ch.id, ch.title, count(DISTINCT pc.repo_id)::int AS projects, count(DISTINCT (c.repo_id, c.sha)) FILTER (WHERE c.sha IS NOT NULL)::int AS commits,
            count(DISTINCT (p.repo_id, p.number)) FILTER (WHERE p.number IS NOT NULL)::int AS "pullRequests"
       FROM project_challenges pc
       JOIN challenges ch ON ch.id = pc.challenge_id
       JOIN repos r ON r.id = pc.repo_id
       LEFT JOIN github_commits c ON c.repo_id = r.id AND ${inWindow("c.committed_at")}
       LEFT JOIN github_pull_requests p ON p.repo_id = r.id AND ${inWindow("p.opened_at")}
      WHERE ${challengeScope}
      GROUP BY ch.id, ch.title ORDER BY commits DESC, ch.title LIMIT ${TOP_CHALLENGES}`,
    window,
  );
  const challengeIds = (challengeRows.rows as { id: number }[]).map((row) => row.id);
  const challengeTrend = await pool.query(
    `SELECT pc.challenge_id AS id, (${TREND_HOURS} - 1 - floor(extract(epoch FROM (now() - c.committed_at)) / 3600))::int AS slot,
            count(*)::int AS commits
       FROM project_challenges pc JOIN repos r ON r.id = pc.repo_id
       JOIN github_commits c ON c.repo_id = r.id
      WHERE pc.challenge_id = ANY($1::int[]) AND r.is_test_account = false AND r.event_key = current_edition()
        AND c.committed_at > now() - interval '${TREND_HOURS} hours' AND c.committed_at <= now()
      GROUP BY pc.challenge_id, slot`,
    [challengeIds],
  );
  const challengeSeries = new Map<number, number[]>();
  for (const row of challengeTrend.rows as { id: number; slot: number; commits: number }[]) {
    const line = challengeSeries.get(row.id) ?? new Array<number>(TREND_HOURS).fill(0);
    line[row.slot] = row.commits;
    challengeSeries.set(row.id, line);
  }
  return {
    challenges: (challengeRows.rows as Omit<ChallengeLeaderboardRow, "series" | "delta">[]).map(
      (row): ChallengeLeaderboardRow => {
        const line = challengeSeries.get(row.id) ?? new Array<number>(TREND_HOURS).fill(0);
        return { ...row, series: line, delta: hourlyChange(line) };
      },
    ),
    projects: (projects.rows as LeaderboardRow[]).map((row): ProjectLeaderboardRow => {
      const line = series.get(row.name) ?? new Array<number>(TREND_HOURS).fill(0);
      return { ...row, series: line, delta: hourlyChange(line) };
    }),
    people: people.rows as LeaderboardRow[],
  };
}

export interface TeamActivity {
  repoId: number;
  commits: number;
  pullRequests: number;
  merged: number;
}

export interface PersonActivity {
  login: string;
  name: string | null;
  commits: number;
  pullRequests: number;
  merged: number;
}

export const windowFilter = (column: string, from: number, to: number) =>
  `($${from}::timestamptz IS NULL OR ${column} >= $${from}) AND ($${to}::timestamptz IS NULL OR ${column} <= $${to})`;

/** Commit and pull-request totals per linked project of the viewed edition inside its activity window (H18). */
export async function teamActivity(
  page: OptionalPage,
  repoIds?: number[],
): Promise<{ teams: TeamActivity[]; total?: number }> {
  const { from, to } = await activityWindow();
  const params: unknown[] = [from, to, repoIds ?? null];
  const { rows } = await pool.query(
    `SELECT l.repo_id AS "repoId",
            (SELECT count(*)::int FROM github_commits c
              WHERE c.repo_id = l.repo_id AND ${windowFilter("c.committed_at", 1, 2)}) AS commits,
            (SELECT count(*)::int FROM github_pull_requests p
              WHERE p.repo_id = l.repo_id AND ${windowFilter("p.opened_at", 1, 2)}) AS "pullRequests",
            (SELECT count(p.merged_at)::int FROM github_pull_requests p
              WHERE p.repo_id = l.repo_id AND ${windowFilter("p.opened_at", 1, 2)}) AS merged
       FROM github_repo_links l
       JOIN repos lr ON lr.id = l.repo_id AND lr.event_key = current_edition()
      WHERE ($3::int[] IS NULL OR l.repo_id = ANY($3))
      ORDER BY l.repo_id ${pageClause(page, params)}`,
    params,
  );
  if (page.limit === undefined) return { teams: rows };
  const { rows: counted } = await pool.query(
    `SELECT count(*)::int AS total
       FROM github_repo_links l
       JOIN repos lr ON lr.id = l.repo_id AND lr.event_key = current_edition()
      WHERE ($1::int[] IS NULL OR l.repo_id = ANY($1))`,
    [repoIds ?? null],
  );
  return { teams: rows, total: counted[0].total as number };
}

/** Commit and pull-request totals per GitHub author of one project; linked accounts show their member name. */
export async function personActivity(repoId: number): Promise<PersonActivity[]> {
  const { from, to } = await activityWindow();
  const { rows } = await pool.query(
    `WITH activity AS (
       SELECT lower(c.author_login) AS login, 1 AS commits, 0 AS pulls, 0 AS merged
         FROM github_commits c
        WHERE c.repo_id = $1 AND c.author_login IS NOT NULL AND ${windowFilter("c.committed_at", 2, 3)}
       UNION ALL
       SELECT lower(p.author_login), 0, 1, (p.merged_at IS NOT NULL)::int
         FROM github_pull_requests p
        WHERE p.repo_id = $1 AND p.author_login IS NOT NULL AND ${windowFilter("p.opened_at", 2, 3)}
     )
     SELECT a.login,
            NULLIF(trim(concat_ws(' ', u.name, u.surname)), '') AS name,
            sum(a.commits)::int AS commits,
            sum(a.pulls)::int AS "pullRequests",
            sum(a.merged)::int AS merged
       FROM activity a
       LEFT JOIN github_accounts ga ON lower(ga.login) = a.login
       LEFT JOIN users u ON u.id = ga.user_id
      GROUP BY a.login, u.name, u.surname
      ORDER BY sum(a.commits) + sum(a.pulls) DESC, a.login`,
    [repoId, from, to],
  );
  return rows;
}

export interface ProjectActivityTotals {
  commits: number;
  pullRequests: number;
  merged: number;
}

/** One project's commit and pull-request totals inside the activity window (H18). */
export async function projectActivityTotals(repoId: number): Promise<ProjectActivityTotals> {
  const { from, to } = await activityWindow();
  const { rows } = await pool.query(
    `SELECT (SELECT count(*)::int FROM github_commits c
              WHERE c.repo_id = $1 AND ${windowFilter("c.committed_at", 2, 3)}) AS commits,
            (SELECT count(*)::int FROM github_pull_requests p
              WHERE p.repo_id = $1 AND ${windowFilter("p.opened_at", 2, 3)}) AS "pullRequests",
            (SELECT count(p.merged_at)::int FROM github_pull_requests p
              WHERE p.repo_id = $1 AND ${windowFilter("p.opened_at", 2, 3)}) AS merged`,
    [repoId, from, to],
  );
  return rows[0];
}

const PULSE_BUCKETS = 24;
const HOUR_MS = 3_600_000;

/** Same visibility rules as the ranking: real teams of the current edition, named authors, inside the window. */
const PULSE_INWINDOW = (column: string) =>
  `($1::timestamptz IS NULL OR ${column} >= $1) AND ($2::timestamptz IS NULL OR ${column} <= $2)`;

/** Activity pulse for the TV: totals and a 24-bucket timeline (H18). */
export async function tvPulse(): Promise<TvPulse> {
  const window = await activityWindow();
  const { from, to } = window;
  const bounded = from != null && to != null && Date.parse(to) > Date.parse(from);
  const end = bounded ? Date.parse(to) : Date.now();
  const start = bounded ? Date.parse(from) : end - PULSE_BUCKETS * HOUR_MS;
  const step = (end - start) / PULSE_BUCKETS;
  const bucketIndex = (column: string) =>
    `LEAST(GREATEST(floor((extract(epoch FROM ${column}) * 1000 - $3::float8) / $4::float8), 0), ${PULSE_BUCKETS - 1})::int`;
  const params = [from, to, start, step];

  const [commitBuckets, prBuckets, mergedBuckets, projectBuckets, totals] = await Promise.all([
    pool.query<{ i: number; n: number }>(
      `SELECT ${bucketIndex("c.committed_at")} AS i, count(*)::int AS n
         FROM github_commits c JOIN repos r ON r.id = c.repo_id
        WHERE r.is_test_account = false AND r.event_key = current_edition()
          AND c.author_login IS NOT NULL AND ${PULSE_INWINDOW("c.committed_at")}
        GROUP BY 1`,
      params,
    ),
    pool.query<{ i: number; n: number }>(
      `SELECT ${bucketIndex("p.opened_at")} AS i, count(*)::int AS n
         FROM github_pull_requests p JOIN repos r ON r.id = p.repo_id
        WHERE r.is_test_account = false AND r.event_key = current_edition()
          AND p.author_login IS NOT NULL AND ${PULSE_INWINDOW("p.opened_at")}
        GROUP BY 1`,
      params,
    ),
    pool.query<{ i: number; n: number }>(
      `SELECT ${bucketIndex("p.merged_at")} AS i, count(*)::int AS n
         FROM github_pull_requests p JOIN repos r ON r.id = p.repo_id
        WHERE r.is_test_account = false AND r.event_key = current_edition()
          AND p.author_login IS NOT NULL AND p.merged_at IS NOT NULL AND ${PULSE_INWINDOW("p.merged_at")}
        GROUP BY 1`,
      params,
    ),
    pool.query<{ i: number; n: number }>(
      `SELECT i, count(DISTINCT repo_id)::int AS n FROM (
         SELECT ${bucketIndex("c.committed_at")} AS i, c.repo_id
           FROM github_commits c JOIN repos r ON r.id = c.repo_id
          WHERE r.is_test_account = false AND r.event_key = current_edition()
            AND c.author_login IS NOT NULL AND ${PULSE_INWINDOW("c.committed_at")}
         UNION ALL
         SELECT ${bucketIndex("p.opened_at")}, p.repo_id
           FROM github_pull_requests p JOIN repos r ON r.id = p.repo_id
          WHERE r.is_test_account = false AND r.event_key = current_edition()
            AND p.author_login IS NOT NULL AND ${PULSE_INWINDOW("p.opened_at")}
       ) a GROUP BY i`,
      params,
    ),
    pool.query(
      `WITH c AS (
         SELECT c.repo_id FROM github_commits c JOIN repos r ON r.id = c.repo_id
          WHERE r.is_test_account = false AND r.event_key = current_edition()
            AND c.author_login IS NOT NULL AND ${PULSE_INWINDOW("c.committed_at")}
       ), p AS (
         SELECT p.repo_id, p.merged_at FROM github_pull_requests p JOIN repos r ON r.id = p.repo_id
          WHERE r.is_test_account = false AND r.event_key = current_edition()
            AND p.author_login IS NOT NULL AND ${PULSE_INWINDOW("p.opened_at")}
       )
       SELECT (SELECT count(*) FROM c)::int AS commits,
              (SELECT count(*) FROM p)::int AS "pullRequests",
              (SELECT count(merged_at) FROM p)::int AS merged,
              (SELECT count(DISTINCT repo_id) FROM (SELECT repo_id FROM c UNION ALL SELECT repo_id FROM p) a)::int AS "activeTeams"`,
      [from, to],
    ),
  ]);

  const buckets: TvPulseBucket[] = Array.from({ length: PULSE_BUCKETS }, (_, i) => ({
    startsAt: new Date(start + i * step).toISOString(),
    commits: 0,
    pullRequests: 0,
    merged: 0,
    projects: 0,
  }));
  for (const row of commitBuckets.rows) (buckets[row.i] as TvPulseBucket).commits = row.n;
  for (const row of prBuckets.rows) (buckets[row.i] as TvPulseBucket).pullRequests = row.n;
  for (const row of mergedBuckets.rows) (buckets[row.i] as TvPulseBucket).merged = row.n;
  for (const row of projectBuckets.rows) (buckets[row.i] as TvPulseBucket).projects = row.n;

  return {
    window,
    totals: totals.rows[0],
    buckets,
  };
}
