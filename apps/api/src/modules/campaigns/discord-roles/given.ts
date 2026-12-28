import type { DiscordRoleKind } from "@hackos/shared/campaigns";
import { config } from "../../../config.js";
import { pool, type Queryable, withTransaction } from "../../../db/pool.js";
import { audit } from "../../../lib/audit.js";
import { getQueue, registerWorker } from "../../../lib/queues.js";
import { liveUserSql } from "../../../lib/sql-predicates.js";
import { captureError } from "../../../runtime/logging.js";
import { createDiscordApi, type DiscordApi, discordAnswers } from "../social/discord-api.js";
import { discordBot } from "../social/index.js";
import { SocialProviderError } from "../social/provider.js";
import {
  type DiscordEditionSettings,
  givesRoles,
  putCommand,
  readDiscordSettings,
} from "./settings.js";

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

interface GivenRow {
  id: number;
  userId: number | null;
  discordUserId: string;
  kind: DiscordRoleKind;
  given: RoleRef | null;
  /** False while nobody knows whether Discord did it. */
  isConfirmed: boolean;
  isOutside: boolean;
  /** Their account is still linked, and they still are what the role says. */
  corresponds: boolean;
}

/** Who should have each role in the current edition, as hackOS says now. */
const ENTITLED = `
  SELECT a.discord_user_id, a.user_id, k.kind
    FROM discord_accounts a JOIN users u ON u.id = a.user_id AND ${liveUserSql("u")}
    CROSS JOIN (VALUES ('sponsor'), ('organizer')) AS k (kind)
   WHERE CASE k.kind
     WHEN 'sponsor' THEN EXISTS (
       SELECT 1 FROM sponsors s JOIN enterprises e ON e.id = s.enterprise_id
        WHERE s.user_id = a.user_id AND e.event_key = current_edition())
     ELSE EXISTS (
       SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id AND r.deleted_at IS NULL
         JOIN discord_settings s ON s.event_key = current_edition() AND r.id = ANY(s.organizer_from)
        WHERE ur.user_id = a.user_id
          AND (ur.event_key IS NULL OR ur.event_key = current_edition())) END`;

const CORRESPONDS = `EXISTS (
  SELECT 1 FROM (${ENTITLED}) n
   WHERE n.discord_user_id = d.discord_user_id AND n.kind = d.kind)`;

const ROW = `d.id, d.user_id AS "userId", d.discord_user_id AS "discordUserId", d.kind,
  CASE WHEN d.role_id IS NOT NULL
       THEN jsonb_build_object('guildId', d.guild_id, 'roleId', d.role_id) END AS given,
  d.is_confirmed AS "isConfirmed", d.is_outside AS "isOutside", ${CORRESPONDS} AS corresponds`;

const isSame = (left: RoleRef | null, right: RoleRef | null) =>
  left?.guildId === right?.guildId && left?.roleId === right?.roleId;

function chosenRole(kind: DiscordRoleKind, settings: DiscordEditionSettings): RoleRef | null {
  const { guildId, roles } = settings;
  const roleId = kind === "sponsor" ? roles.sponsorRoleId : roles.organizerRoleId;
  return guildId && roleId ? { guildId, roleId } : null;
}

/** Turning one off gives no more, but who has it keeps it while it corresponds. */
export const wantedOf = (row: GivenRow, settings: DiscordEditionSettings): RoleRef | null =>
  row.corresponds ? (chosenRole(row.kind, settings) ?? row.given) : null;

/** One row for each role that corresponds to somebody, so there is something to give. */
async function noteWhoCorresponds(settings: DiscordEditionSettings, discordUserId?: string) {
  const kinds = (["sponsor", "organizer"] as const).filter((kind) => chosenRole(kind, settings));
  if (kinds.length === 0) return;
  await pool.query(
    `INSERT INTO discord_given_roles AS d (discord_user_id, user_id, kind)
     SELECT discord_user_id, user_id, kind FROM (${ENTITLED}) n
      WHERE kind = ANY($1::text[]) AND ($2::text IS NULL OR discord_user_id = $2)
     ON CONFLICT (event_key, discord_user_id, kind) DO UPDATE SET user_id = excluded.user_id
       WHERE d.user_id IS DISTINCT FROM excluded.user_id`,
    [kinds, discordUserId ?? null],
  );
}

/** Of one Discord account, or of everybody whose turn it is. */
export async function readGivenRoles(db: Queryable, discordUserId?: string): Promise<GivenRow[]> {
  const { rows } = await db.query<GivenRow>(
    `SELECT ${ROW} FROM discord_given_roles d
      WHERE d.event_key = current_edition()
        AND CASE WHEN $1::text IS NULL THEN d.next_try_at <= now() ELSE d.discord_user_id = $1 END
      ORDER BY d.next_try_at, d.id`,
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

async function lease(id: number): Promise<GivenRow | null> {
  const { rows } = await pool.query<GivenRow>(
    `UPDATE discord_given_roles d SET leased_until = now() + make_interval(secs => $2)
      WHERE d.id = $1 AND (d.leased_until IS NULL OR d.leased_until < now())
      RETURNING ${ROW}`,
    [id, LEASE_SECONDS],
  );
  return rows[0] ?? null;
}

/** What Discord has now, and its trace in the audit (H53) while there is an account to name. */
const record = (
  { id, userId, kind }: GivenRow,
  { had, now, isOutside = false }: { had: boolean; now: RoleRef | null; isOutside?: boolean },
): Promise<void> =>
  withTransaction(async (client) => {
    await client.query(
      `UPDATE discord_given_roles
          SET guild_id = $2, role_id = $3::text, is_confirmed = $3::text IS NOT NULL, is_outside = $4
        WHERE id = $1`,
      [id, now?.guildId ?? null, now?.roleId ?? null, isOutside],
    );
    const has = now !== null;
    if (userId === null || had === has) return;
    await audit(client, {
      actorId: null,
      entityType: "user",
      entityId: userId,
      action: `discord_${kind}_role_${has ? "given" : "taken"}`,
    });
  });

const writeIntent = (id: number, { guildId, roleId }: RoleRef) =>
  pool.query(
    "UPDATE discord_given_roles SET guild_id = $2, role_id = $3, is_confirmed = false WHERE id = $1",
    [id, guildId, roleId],
  );

async function release(id: number, isDone: boolean): Promise<void> {
  await pool.query(
    `UPDATE discord_given_roles
        SET leased_until = NULL, attempts = CASE WHEN $2 THEN 0 ELSE attempts + 1 END,
            next_try_at = CASE WHEN $2 THEN now() ELSE
              now() + make_interval(mins => least(2 ^ least(attempts, 10), $3)::int) END
      WHERE id = $1`,
    [id, isDone, MAX_WAIT_MINUTES],
  );
}

const isSettled = (row: GivenRow, wanted: RoleRef | null) =>
  isSame(row.given, wanted) && (wanted === null || row.isConfirmed);

/** One role of one account. `true` when Discord and hackOS say the same at the end. */
async function makeEqual(row: GivenRow, giveAgain: boolean): Promise<boolean> {
  const wanted = wantedOf(row, await readDiscordSettings(pool));
  const api = createDiscordApi(discordBot());
  const stays = isSame(row.given, wanted);
  if (row.given && !stays) {
    await take(api, row.given, row.discordUserId);
    await record(row, { had: row.isConfirmed, now: null });
  }
  if (!wanted || (isSettled(row, wanted) && !giveAgain)) return true;
  const had = stays && row.isConfirmed;
  if (!had) await writeIntent(row.id, wanted);
  try {
    const isThere = await give(api, wanted, row.discordUserId);
    await record(row, { had, now: isThere ? wanted : null, isOutside: !isThere });
    return isThere;
  } catch (error) {
    if (!had && isRefusal(error)) await record(row, { had, now: null });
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
  await noteWhoCorresponds(await readDiscordSettings(pool), discordUserId);
  for (const { id } of await readGivenRoles(pool, discordUserId)) await settle(id, true);
  await forgetWhatIsOver();
}

const forgetWhatIsOver = () =>
  pool.query(
    `DELETE FROM discord_given_roles d
      WHERE d.event_key = current_edition() AND d.role_id IS NULL
        AND (d.leased_until IS NULL OR d.leased_until < now()) AND NOT ${CORRESPONDS}`,
  );

export async function processDiscordRoles(stopping?: AbortSignal): Promise<void> {
  if (!config.DISCORD_BOT_TOKEN || !(await isEditionOpen())) return;
  const settings = await readDiscordSettings(pool);
  await noteWhoCorresponds(settings);
  const rows = await readGivenRoles(pool);
  for (const row of rows.filter((one) => !isSettled(one, wantedOf(one, settings)))) {
    if (stopping?.aborted) return;
    try {
      await settle(row.id);
    } catch (error) {
      captureError("worker", error, { queue: QUEUE, discordGivenRoleId: row.id });
    }
  }
  await forgetWhatIsOver();
}

/** Inviting the bot again or another address of the API leaves the server without a working command. */
export async function keepDiscordCommand(): Promise<void> {
  if (!config.DISCORD_BOT_TOKEN || !(await isEditionOpen())) return;
  const { guildId, roles } = await readDiscordSettings(pool);
  if (!guildId || !givesRoles(roles)) return;
  await putCommand(createDiscordApi(discordBot()), guildId);
}

registerWorker(QUEUE, ({ name }, _token, signal) =>
  name === COMMAND_JOB ? keepDiscordCommand() : processDiscordRoles(signal),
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
