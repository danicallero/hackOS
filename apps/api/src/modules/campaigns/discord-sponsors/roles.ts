import type { DiscordSponsorStatus } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { PoolClient } from "pg";
import { config } from "../../../config.js";
import { pool, withTransaction } from "../../../db/pool.js";
import { audit } from "../../../lib/audit.js";
import { isSyntheticOperator } from "../../../lib/fixture-subject-scope.js";
import { getQueue, registerWorker } from "../../../lib/queues.js";
import { liveUserSql } from "../../../lib/sql-predicates.js";
import { ConflictError } from "../../../runtime/errors.js";
import { captureError } from "../../../runtime/logging.js";
import { notifyMany } from "../../notifications/service.js";
import { createDiscordApi } from "../social/discord-api.js";
import { discordBot } from "../social/index.js";
import { SocialProviderError } from "../social/provider.js";
import { readDiscordAccount } from "./link.js";
import { type DiscordEditionSettings, readDiscordSettings } from "./settings.js";

const QUEUE = "discord-sponsor-roles";
const TICK_MS = 60_000;
/** Longer than the two calls to Discord a turn makes, of 15 s each. */
const LEASE_SECONDS = 60;
const MAX_WAIT_MINUTES = 60;

interface DiscordRoleRef {
  guildId: string;
  roleId: string;
}

interface AskedRow {
  id: number;
  userId: number | null;
  discordUserId: string;
  given: DiscordRoleRef | null;
  isLinked: boolean;
}

const IS_LINKED = `EXISTS (
  SELECT 1 FROM sponsors s
    JOIN enterprises e ON e.id = s.enterprise_id
    JOIN users u ON u.id = s.user_id
   WHERE s.user_id = d.user_id AND e.event_key = d.event_key AND ${liveUserSql("u")})`;

const ROW = `d.id, d.user_id AS "userId", d.discord_user_id AS "discordUserId",
  CASE WHEN d.given_role_id IS NOT NULL
       THEN jsonb_build_object('guildId', d.given_guild_id, 'roleId', d.given_role_id) END AS given,
  ${IS_LINKED} AS "isLinked"`;

const isSame = (left: DiscordRoleRef | null, right: DiscordRoleRef | null) =>
  left?.guildId === right?.guildId && left?.roleId === right?.roleId;

/** Turning it off closes the door, but who already came in keeps the role while they are a sponsor. */
function wantedOf(
  { given, isLinked }: AskedRow,
  { guildId, sponsors }: DiscordEditionSettings,
): DiscordRoleRef | null {
  if (!isLinked) return null;
  return guildId && sponsors ? { guildId, roleId: sponsors.roleId } : given;
}

const rolePath = ({ guildId, roleId }: DiscordRoleRef, discordUserId: string) =>
  `/guilds/${guildId}/members/${discordUserId}/roles/${roleId}`;

async function lease(id: number): Promise<AskedRow | null> {
  const { rows } = await pool.query<AskedRow>(
    `UPDATE discord_sponsors d SET leased_until = now() + make_interval(secs => $2)
      WHERE d.id = $1 AND (d.leased_until IS NULL OR d.leased_until < now())
      RETURNING ${ROW}`,
    [id, LEASE_SECONDS],
  );
  return rows[0] ?? null;
}

/** What Discord has now, and its trace in the audit (H53) while there is an account to name. */
const record = ({ id, userId }: AskedRow, given: DiscordRoleRef | null): Promise<void> =>
  withTransaction(async (client) => {
    await client.query(
      "UPDATE discord_sponsors SET given_guild_id = $2, given_role_id = $3 WHERE id = $1",
      [id, given?.guildId ?? null, given?.roleId ?? null],
    );
    if (userId === null) return;
    await audit(client, {
      actorId: null,
      entityType: "user",
      entityId: userId,
      action: given ? "discord_role_given" : "discord_role_taken",
    });
  });

async function release(id: number): Promise<void> {
  await pool.query(
    "UPDATE discord_sponsors SET leased_until = NULL, attempts = 0, next_try_at = now() WHERE id = $1",
    [id],
  );
  await pool.query(
    "DELETE FROM discord_sponsors WHERE id = $1 AND user_id IS NULL AND given_role_id IS NULL",
    [id],
  );
}

const retryLater = (id: number) =>
  pool.query(
    `UPDATE discord_sponsors
        SET leased_until = NULL, attempts = attempts + 1,
            next_try_at = now() + make_interval(mins => least(2 ^ least(attempts, 10), $2)::int)
      WHERE id = $1`,
    [id, MAX_WAIT_MINUTES],
  );

/** Makes Discord say the same as hackOS about one account. False when it could not. */
async function settle(id: number): Promise<boolean> {
  const row = await lease(id);
  if (!row) return false;
  try {
    const wanted = wantedOf(row, await readDiscordSettings(pool));
    const api = createDiscordApi(discordBot());
    if (row.given && !isSame(row.given, wanted)) {
      await api.remove("take role", rolePath(row.given, row.discordUserId));
      await record(row, null);
    }
    if (wanted && !isSame(row.given, wanted)) {
      await api.change("give role", "PUT", rolePath(wanted, row.discordUserId));
      await record(row, wanted);
    }
  } catch (error) {
    await retryLater(id);
    if (error instanceof SocialProviderError) return false;
    throw error;
  }
  await release(id);
  return true;
}

/** Whoever can add them to a company is told, once per request. */
async function tellWhoManagesSponsors(client: PoolClient, userId: number): Promise<void> {
  const { rows } = await client.query<{ id: number; person: string }>(
    `SELECT u.id, coalesce(nullif(concat_ws(' ', p.name, p.surname), ''), p.email) AS person
       FROM users p CROSS JOIN users u
      WHERE p.id = $1 AND ${liveUserSql("u")} AND NOT u.is_test_account AND EXISTS (
        SELECT 1 FROM user_effective_capabilities e
         WHERE e.user_id = u.id AND e.capability = ANY($2::text[]))
      ORDER BY u.id`,
    [userId, [CAPABILITIES.SPONSORS_MANAGE, CAPABILITIES.ADMIN_ALL]],
  );
  await notifyMany(
    client,
    rows.map(({ id, person }) => ({
      userId: id,
      category: "sponsors",
      payload: { template: "sponsors.discordRoleAsked", vars: { person }, kind: "sponsors" },
    })),
  );
}

async function writeRequest(
  client: PoolClient,
  userId: number,
  discordUserId: string,
  role: DiscordRoleRef,
): Promise<AskedRow> {
  const { rows: found } = await client.query<{ id: number; userId: number | null }>(
    `SELECT id, user_id AS "userId" FROM discord_sponsors
      WHERE event_key = current_edition() AND (discord_user_id = $1 OR user_id = $2)
      ORDER BY id FOR UPDATE`,
    [discordUserId, userId],
  );
  await client.query(
    `UPDATE discord_sponsors SET user_id = NULL, next_try_at = now()
      WHERE event_key = current_edition() AND user_id = $1 AND discord_user_id <> $2`,
    [userId, discordUserId],
  );
  // Asking again gives again a role that somebody took away in Discord.
  const { rows } = await client.query<AskedRow>(
    `INSERT INTO discord_sponsors AS d (user_id, discord_user_id) VALUES ($1, $2)
     ON CONFLICT (event_key, discord_user_id) DO UPDATE
       SET user_id = excluded.user_id, attempts = 0, next_try_at = now(),
           given_guild_id = CASE WHEN (d.given_guild_id, d.given_role_id) = ($3, $4)
                                 THEN NULL ELSE d.given_guild_id END,
           given_role_id = CASE WHEN (d.given_guild_id, d.given_role_id) = ($3, $4)
                                THEN NULL ELSE d.given_role_id END
       WHERE d.user_id IS NULL OR d.user_id = excluded.user_id
     RETURNING ${ROW}`,
    [userId, discordUserId, role.guildId, role.roleId],
  );
  const [row] = rows;
  if (!row) {
    throw new ConflictError("Another hackOS account already uses that Discord account", {
      code: ERROR_REASONS.DISCORD_ACCOUNT_TAKEN,
    });
  }
  const isNew = !found.some((one) => one.id === row.id && one.userId === userId);
  if (isNew) {
    await audit(client, {
      actorId: userId,
      entityType: "user",
      entityId: userId,
      action: "discord_role_requested",
    });
    if (!row.isLinked) await tellWhoManagesSponsors(client, userId);
  }
  return row;
}

/** #1420, H43: the role goes to who represents a company, now or as soon as the team links them. */
export async function askForSponsorRole(
  userId: number,
  token: string,
): Promise<DiscordSponsorStatus> {
  const account = readDiscordAccount(token);
  const { guildId, sponsors } = await readDiscordSettings(pool);
  if (guildId !== account.guildId || !sponsors || (await isSyntheticOperator(pool, userId))) {
    throw new ConflictError("Discord roles are not being given now", {
      code: ERROR_REASONS.DISCORD_SPONSORS_CLOSED,
    });
  }
  const { id, isLinked } = await withTransaction((client) =>
    writeRequest(client, userId, account.id, { guildId, roleId: sponsors.roleId }),
  );
  if (!isLinked) return "waiting";
  return (await settle(id)) ? "given" : "pending";
}

/** One tick. Only the current edition: a finished one keeps its people as they were. */
export async function processDiscordSponsors(stopping?: AbortSignal): Promise<void> {
  if (!config.DISCORD_BOT_TOKEN) return;
  const settings = await readDiscordSettings(pool);
  const { rows } = await pool.query<AskedRow>(
    `SELECT ${ROW} FROM discord_sponsors d
      WHERE d.event_key = current_edition() AND d.next_try_at <= now() ORDER BY d.next_try_at, d.id`,
  );
  const isSettled = (row: AskedRow) =>
    isSame(row.given, wantedOf(row, settings)) && !(row.userId === null);
  for (const { id } of rows.filter((row) => !isSettled(row))) {
    if (stopping?.aborted) return;
    try {
      await settle(id);
    } catch (error) {
      captureError("worker", error, { queue: QUEUE, discordSponsorId: id });
    }
  }
}

registerWorker(QUEUE, (_job, _token, signal) => processDiscordSponsors(signal));

export async function scheduleDiscordSponsors(): Promise<void> {
  if (config.isTest) return;
  await getQueue(QUEUE).add(
    QUEUE,
    {},
    { repeat: { every: TICK_MS }, jobId: QUEUE, removeOnComplete: true, removeOnFail: true },
  );
}
