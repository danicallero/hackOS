import type { DiscordAccountStatus } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { PoolClient } from "pg";
import { config } from "../../../config.js";
import { pool, withTransaction } from "../../../db/pool.js";
import { audit } from "../../../lib/audit.js";
import { isSyntheticOperator } from "../../../lib/fixture-subject-scope.js";
import { ConflictError } from "../../../runtime/errors.js";
import { socialUnavailable } from "../social/channels.js";
import { SocialProviderError } from "../social/provider.js";
import { answerAgain, readAsked } from "./answers.js";
import { isEditionOpen, readHeldRoles, settleAccount } from "./given.js";
import { authorizeUrl, type DiscordIdentity, identify } from "./oauth.js";
import { givesRoles, readDiscordSettings } from "./settings.js";

async function isAvailableTo(userId: number): Promise<boolean> {
  if (!config.DISCORD_BOT_TOKEN || !config.DISCORD_CLIENT_SECRET) return false;
  const { roles } = await readDiscordSettings(pool);
  return givesRoles(roles) && (await isEditionOpen()) && !(await isSyntheticOperator(pool, userId));
}

async function readAccount(userId: number): Promise<DiscordIdentity | null> {
  const { rows } = await pool.query<DiscordIdentity>(
    "SELECT discord_user_id AS id, username FROM discord_accounts WHERE user_id = $1",
    [userId],
  );
  return rows[0] ?? null;
}

export async function isLinked(discordUserId: string): Promise<boolean> {
  const { rowCount } = await pool.query(
    "SELECT 1 FROM discord_accounts WHERE discord_user_id = $1",
    [discordUserId],
  );
  return rowCount === 1;
}

export async function getDiscordAccount(userId: number): Promise<DiscordAccountStatus> {
  const [isAvailable, account, settings] = await Promise.all([
    isAvailableTo(userId),
    readAccount(userId),
    readDiscordSettings(pool),
  ]);
  const [rows, asked] = account
    ? await Promise.all([readHeldRoles(pool, account.id), readAsked(account.id)])
    : [[], null];
  const { guildId } = settings;
  return {
    isAvailable,
    username: account?.username ?? null,
    serverUrl:
      guildId &&
      ["https://discord.com/channels", guildId, asked?.channelId].filter(Boolean).join("/"),
    roles: rows
      .filter(({ isWanted }) => isWanted)
      .map(({ roleId, name, color, isConfirmed, isOutside }) => ({
        ...{ id: roleId, name, color },
        status: isConfirmed ? "given" : isOutside ? "outside" : "pending",
      })),
  };
}

const asking = async <T>(ask: () => Promise<T>): Promise<T> => {
  try {
    return await ask();
  } catch (error) {
    throw error instanceof SocialProviderError ? socialUnavailable(error) : error;
  }
};

async function assertAvailableTo(userId: number): Promise<void> {
  if (await isAvailableTo(userId)) return;
  throw new ConflictError("Discord roles are not being given now", {
    code: ERROR_REASONS.DISCORD_ROLES_CLOSED,
  });
}

export async function startDiscordLink(userId: number): Promise<{ url: string }> {
  await assertAvailableTo(userId);
  return { url: await asking(() => authorizeUrl(userId)) };
}

const auditOf = (
  client: PoolClient,
  actorId: number,
  userId: number,
  action: "discord_linked" | "discord_unlinked",
) => audit(client, { actorId, entityType: "user", entityId: userId, action });

/** Whoever signed in to that Discord account last is its owner, so nobody is left locked out. */
async function writeAccount(
  client: PoolClient,
  userId: number,
  { id, username }: DiscordIdentity,
): Promise<string | null> {
  await client.query("SELECT pg_advisory_xact_lock(hashtext('discord_accounts'))");
  const { rows: found } = await client.query<{ user_id: number; discord_user_id: string }>(
    "SELECT user_id, discord_user_id FROM discord_accounts WHERE user_id = $1 OR discord_user_id = $2",
    [userId, id],
  );
  const own = found.find(({ user_id }) => user_id === userId);
  const other = found.find(({ user_id }) => user_id !== userId);
  if (other) {
    await client.query("DELETE FROM discord_accounts WHERE user_id = $1", [other.user_id]);
    await auditOf(client, userId, other.user_id, "discord_unlinked");
  }
  await client.query(
    `INSERT INTO discord_accounts (user_id, discord_user_id, username) VALUES ($1, $2, $3)
     ON CONFLICT (user_id) DO UPDATE
       SET discord_user_id = excluded.discord_user_id, username = excluded.username`,
    [userId, id, username],
  );
  if (own?.discord_user_id === id) return null;
  await auditOf(client, userId, userId, "discord_linked");
  return own?.discord_user_id ?? null;
}

/** #2155: only a sign-in to Discord proves whose account it is. */
export async function linkDiscordAccount(
  userId: number,
  answer: { code: string; state: string },
): Promise<DiscordAccountStatus> {
  await assertAvailableTo(userId);
  const identity = await asking(() => identify(userId, answer));
  const previous = await withTransaction((client) => writeAccount(client, userId, identity));
  if (previous) await settleAccount(previous);
  await settleAccount(identity.id);
  const status = await getDiscordAccount(userId);
  await answerAgain(identity.id);
  return status;
}

export async function checkDiscordRoles(userId: number): Promise<DiscordAccountStatus> {
  const account = await readAccount(userId);
  if (account) await settleAccount(account.id);
  return getDiscordAccount(userId);
}

export async function unlinkDiscordAccount(userId: number): Promise<DiscordAccountStatus> {
  const unlinked = await withTransaction(async (client) => {
    const { rows } = await client.query<{ id: string }>(
      "DELETE FROM discord_accounts WHERE user_id = $1 RETURNING discord_user_id AS id",
      [userId],
    );
    if (rows[0]) await auditOf(client, userId, userId, "discord_unlinked");
    return rows[0]?.id;
  });
  if (unlinked) await settleAccount(unlinked);
  return getDiscordAccount(userId);
}
