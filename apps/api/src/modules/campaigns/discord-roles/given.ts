import { config } from "../../../config.js";
import { pool, type Queryable, withTransaction } from "../../../db/pool.js";
import { audit } from "../../../lib/audit.js";
import { getQueue, registerWorker } from "../../../lib/queues.js";
import { liveUserSql } from "../../../lib/sql-predicates.js";
import { captureError } from "../../../runtime/logging.js";
import { putCommands } from "../discord-commands/registered.js";
import { createDiscordApi, type DiscordApi, discordAnswers } from "../social/discord-api.js";
import { discordBot } from "../social/index.js";
import { SocialProviderError } from "../social/provider.js";
import { givesRoles, readDiscordSettings, refreshRoleNames } from "./settings.js";

const QUEUE = "discord-roles";
const TICK_MS = 60_000;
const COMMAND_JOB = "discord-command";
const COMMAND_TICK_MS = 60 * 60_000;
/** Longer than the five calls to Discord a turn makes, of 15 s each. */
const LEASE_SECONDS = 90;
const MAX_WAIT_MINUTES = 60;

interface RoleRef {
  guildId: string;
  roleId: string;
}

interface HeldRow extends RoleRef {
  id: number;
  userId: number | null;
  discordUserId: string;
  name: string;
  color: string | null;
  /** hackOS gave it, or asked Discord to. */
  isHeld: boolean;
  /** False while nobody knows whether Discord did it. */
  isConfirmed: boolean;
  isOutside: boolean;
  /** Their account is still linked and hackOS says that the role is theirs. */
  isWanted: boolean;
}

/** Which roles each account should have in the current edition, as hackOS says now. */
const ENTITLED = `
  SELECT a.discord_user_id, a.user_id, p.guild_id, p.role_id,
         max(p.role_name) AS role_name, max(p.role_color) AS role_color, bool_or(p.is_on) AS is_on
    FROM discord_accounts a JOIN users u ON u.id = a.user_id AND ${liveUserSql("u")}
    JOIN discord_role_pairs p ON p.event_key = current_edition()
   WHERE CASE WHEN p.hackos_role_id IS NULL THEN EXISTS (
       SELECT 1 FROM sponsors s JOIN enterprises e ON e.id = s.enterprise_id
        WHERE s.user_id = a.user_id AND e.event_key = current_edition())
     ELSE EXISTS (
       SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id AND r.deleted_at IS NULL
        WHERE ur.user_id = a.user_id AND ur.role_id = p.hackos_role_id
          AND (ur.event_key IS NULL OR ur.event_key = current_edition())) END
   GROUP BY a.discord_user_id, a.user_id, p.guild_id, p.role_id`;

/** Turning one off gives no more, but who has it keeps it while it corresponds. */
const HELD = `
  SELECT h.id, h.user_id AS "userId", h.discord_user_id AS "discordUserId",
         h.guild_id AS "guildId", h.role_id AS "roleId",
         coalesce(n.role_name, h.role_name) AS name, n.role_color AS color,
         h.is_held AS "isHeld", h.is_confirmed AS "isConfirmed", h.is_outside AS "isOutside",
         n.role_id IS NOT NULL AND (n.is_on OR h.is_held) AS "isWanted"
    FROM discord_held_roles h
    LEFT JOIN (${ENTITLED}) n USING (discord_user_id, guild_id, role_id)
   WHERE h.event_key = current_edition()`;

/** One row for each role that corresponds to somebody, so there is something to give. */
async function noteWhoCorresponds(discordUserId?: string) {
  await pool.query(
    `INSERT INTO discord_held_roles AS h (discord_user_id, user_id, guild_id, role_id, role_name)
     SELECT discord_user_id, user_id, guild_id, role_id, role_name FROM (${ENTITLED}) n
      WHERE is_on AND ($1::text IS NULL OR discord_user_id = $1)
     ON CONFLICT (event_key, discord_user_id, guild_id, role_id) DO UPDATE
       SET user_id = excluded.user_id, role_name = excluded.role_name
       WHERE (h.user_id, h.role_name) IS DISTINCT FROM (excluded.user_id, excluded.role_name)`,
    [discordUserId ?? null],
  );
}

/** Of one Discord account, or of everybody whose turn it is. */
export async function readHeldRoles(db: Queryable, discordUserId?: string): Promise<HeldRow[]> {
  const { rows } = await db.query<HeldRow>(
    `${HELD} AND CASE WHEN $1::text IS NULL THEN h.next_try_at <= now()
                      ELSE h.discord_user_id = $1 END
      ORDER BY h.next_try_at, h.id`,
    [discordUserId ?? null],
  );
  return rows;
}

const memberPath = ({ guildId }: RoleRef, discordUserId: string) =>
  `/guilds/${guildId}/members/${discordUserId}`;

const isRefusal = (error: unknown) =>
  error instanceof SocialProviderError && error.code === "channel_disconnected";

async function isBotIn(api: DiscordApi, { guildId }: RoleRef): Promise<boolean> {
  const servers = await api.read("list servers", discordAnswers.servers, "/users/@me/guilds");
  return servers.some(({ id }) => id === guildId);
}

/** A server that the bot has left cannot be asked for anything, and waiting changes nothing. */
async function take(api: DiscordApi, given: RoleRef, discordUserId: string): Promise<void> {
  try {
    await api.remove("take role", `${memberPath(given, discordUserId)}/roles/${given.roleId}`);
  } catch (error) {
    if (!isRefusal(error) || (await isBotIn(api, given))) throw error;
  }
}

/** False when the person is not in the server, the usual reason for a role that cannot be given. */
async function give(api: DiscordApi, wanted: RoleRef, discordUserId: string): Promise<boolean> {
  const member = memberPath(wanted, discordUserId);
  try {
    await api.change("give role", "PUT", `${member}/roles/${wanted.roleId}`);
    return true;
  } catch (error) {
    if (!isRefusal(error) || !(await isBotIn(api, wanted))) throw error;
    const isThere = await api.read("read person", discordAnswers.person, member).then(
      () => true,
      (failure) => {
        if (isRefusal(failure)) return false;
        throw failure;
      },
    );
    if (isThere) throw error;
    return false;
  }
}

async function lease(id: number): Promise<HeldRow | null> {
  const { rowCount } = await pool.query(
    `UPDATE discord_held_roles SET leased_until = now() + make_interval(secs => $2)
      WHERE id = $1 AND (leased_until IS NULL OR leased_until < now())`,
    [id, LEASE_SECONDS],
  );
  if (!rowCount) return null;
  const { rows } = await pool.query<HeldRow>(`${HELD} AND h.id = $1`, [id]);
  return rows[0] ?? null;
}

/** What Discord has now, and its trace in the audit (H53) while there is an account to name. */
const record = (
  { id, userId, name, isConfirmed: had }: HeldRow,
  has: boolean,
  isOutside = false,
): Promise<void> =>
  withTransaction(async (client) => {
    await client.query(
      `UPDATE discord_held_roles SET is_held = $2, is_confirmed = $2, is_outside = $3
        WHERE id = $1`,
      [id, has, isOutside],
    );
    if (userId === null || had === has) return;
    const what = { discordRole: name };
    await audit(client, {
      ...{ actorId: null, entityType: "user", entityId: userId },
      ...(has
        ? { action: "discord_role_given", after: what }
        : { action: "discord_role_taken", before: what }),
    });
  });

const writeIntent = (id: number) =>
  pool.query("UPDATE discord_held_roles SET is_held = true WHERE id = $1", [id]);

async function release(id: number, isDone: boolean): Promise<void> {
  await pool.query(
    `UPDATE discord_held_roles
        SET leased_until = NULL, attempts = CASE WHEN $2 THEN 0 ELSE attempts + 1 END,
            next_try_at = CASE WHEN $2 THEN now() ELSE
              now() + make_interval(mins => least(2 ^ least(attempts, 10), $3)::int) END
      WHERE id = $1`,
    [id, isDone, MAX_WAIT_MINUTES],
  );
}

const isSettled = ({ isWanted, isHeld, isConfirmed }: HeldRow) =>
  isWanted ? isConfirmed : !isHeld;

/** One role of one account. `true` when Discord and hackOS say the same at the end. */
async function makeEqual(row: HeldRow, giveAgain: boolean): Promise<boolean> {
  if (isSettled(row) && !(row.isWanted && giveAgain)) return true;
  const api = createDiscordApi(discordBot());
  if (!row.isWanted) {
    await take(api, row, row.discordUserId);
    await record(row, false);
    return true;
  }
  if (!row.isConfirmed) await writeIntent(row.id);
  try {
    const isThere = await give(api, row, row.discordUserId);
    await record(row, isThere, !isThere);
    return isThere;
  } catch (error) {
    if (!row.isConfirmed && isRefusal(error)) await record(row, false);
    throw error;
  }
}

async function settle(id: number, giveAgain = false): Promise<void> {
  const row = await lease(id);
  if (!row) return;
  let isDone = false;
  try {
    isDone = await makeEqual(row, giveAgain);
  } catch (error) {
    // `api` logs it, and the row waits for its next turn.
    if (!(error instanceof SocialProviderError)) throw error;
  } finally {
    await release(id, isDone);
  }
}

/** A finished edition gives and takes nothing: what it left in Discord stays. */
export async function isEditionOpen(): Promise<boolean> {
  const { rowCount } = await pool.query(
    "SELECT 1 FROM editions WHERE event_key = current_edition() AND status <> 'closed'",
  );
  return rowCount === 1;
}

/** At once for one account, giving again what somebody took away by hand in Discord. */
export async function settleAccount(discordUserId: string): Promise<void> {
  if (!config.DISCORD_BOT_TOKEN || !(await isEditionOpen())) return;
  await noteWhoCorresponds(discordUserId);
  for (const { id } of await readHeldRoles(pool, discordUserId)) await settle(id, true);
  await forgetWhatIsOver();
}

const forgetWhatIsOver = () =>
  pool.query(
    `DELETE FROM discord_held_roles h
      WHERE h.event_key = current_edition() AND NOT h.is_held
        AND (h.leased_until IS NULL OR h.leased_until < now())
        AND NOT EXISTS (
          SELECT 1 FROM (${ENTITLED}) n
           WHERE n.is_on AND (n.discord_user_id, n.guild_id, n.role_id)
             = (h.discord_user_id, h.guild_id, h.role_id))`,
  );

export async function processDiscordRoles(stopping?: AbortSignal): Promise<void> {
  if (!config.DISCORD_BOT_TOKEN || !(await isEditionOpen())) return;
  await noteWhoCorresponds();
  const rows = await readHeldRoles(pool);
  for (const row of rows.filter((one) => !isSettled(one))) {
    if (stopping?.aborted) return;
    try {
      await settle(row.id);
    } catch (error) {
      captureError("worker", error, { queue: QUEUE, discordHeldRoleId: row.id });
    }
  }
  await forgetWhatIsOver();
}

/** Whose account it is, unless they can no longer sign in to hackOS. */
export async function readLinkedUser(discordUserId: string): Promise<number | null> {
  const { rows } = await pool.query<{ user_id: number }>(
    `SELECT d.user_id FROM discord_accounts d
       JOIN users u ON u.id = d.user_id AND u.account_state = 'active'
      WHERE d.discord_user_id = $1`,
    [discordUserId],
  );
  return rows[0]?.user_id ?? null;
}

/** Inviting the bot again, or another address of the API leaves the server without working commands. */
export async function keepDiscordCommands(): Promise<void> {
  if (!config.DISCORD_BOT_TOKEN || !(await isEditionOpen())) return;
  const { guildId, roles } = await readDiscordSettings(pool);
  if (!guildId) return;
  const api = createDiscordApi(discordBot());
  // The settings say when Discord cannot call this hackOS.
  await putCommands(api, guildId, givesRoles(roles));
  await refreshRoleNames(api, guildId);
}

registerWorker(QUEUE, ({ name }, _token, signal) =>
  name === COMMAND_JOB ? keepDiscordCommands() : processDiscordRoles(signal),
);

export async function scheduleDiscordRoles(): Promise<void> {
  if (config.isTest) return;
  const jobs = [
    [QUEUE, TICK_MS],
    [COMMAND_JOB, COMMAND_TICK_MS],
  ] as const;
  for (const [name, every] of jobs) {
    await getQueue(QUEUE).add(
      name,
      {},
      { repeat: { every }, jobId: name, removeOnComplete: true, removeOnFail: true },
    );
  }
}
