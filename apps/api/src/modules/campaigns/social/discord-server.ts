import { isDeepStrictEqual } from "node:util";
import { canGiveDiscordRole, type DiscordServerSettings } from "@hackos/shared/campaigns";
import { ERROR_REASONS, type ErrorReason } from "@hackos/shared/error-reasons";
import { config } from "../../../config.js";
import { pool, type Queryable, withTransaction } from "../../../db/pool.js";
import { audit } from "../../../lib/audit.js";
import { lockEventSettings } from "../../../lib/event-info.js";
import { BadRequestError, ConflictError } from "../../../runtime/errors.js";
import { putCommands, removeCommands } from "../discord-commands/registered.js";
import {
  type DiscordEditionSettings,
  givesRoles,
  readDiscordSettings,
  readRoleOptions,
  writeRolePairs,
} from "../discord-roles/settings.js";
import { socialUnavailable } from "./channels.js";
import { createDiscordApi, discordAnswers } from "./discord-api.js";
import { BOT_PERMISSIONS } from "./discord-channels.js";
import { discordBot } from "./index.js";
import { SocialProviderError } from "./provider.js";

type ServerChoice = Pick<DiscordServerSettings, "serverId" | "roles">;
type RoleOptions = DiscordServerSettings["roleOptions"];

const inviteUrl = (botId: string) => (permissions: bigint) => {
  const query = new URLSearchParams({
    ...{ client_id: botId, scope: "bot", permissions: permissions.toString() },
  });
  return `https://discord.com/oauth2/authorize?${query}`;
};

/** The settings say what is missing or failed with the same 503 as the rest of Discord. */
async function asking<T>(ask: () => Promise<T>): Promise<T> {
  try {
    return await ask();
  } catch (error) {
    throw error instanceof SocialProviderError ? socialUnavailable(error) : error;
  }
}

async function readServer(serverId: string | null) {
  if (!config.DISCORD_BOT_TOKEN) return { bot: null, roleOptions: null };
  const api = createDiscordApi(discordBot());
  const [me, servers] = await Promise.all([
    api.read("read bot", discordAnswers.me, "/users/@me"),
    api.read("list servers", discordAnswers.servers, "/users/@me/guilds"),
  ]);
  const invite = inviteUrl(me.id);
  const isThere = servers.some(({ id }) => id === serverId);
  return {
    bot: { name: me.username, inviteUrl: invite(BOT_PERMISSIONS), servers },
    roleOptions: serverId && isThere ? await readRoleOptions(api, serverId, invite) : null,
  };
}

const choiceOf = ({ guildId, roles }: DiscordEditionSettings): ServerChoice => ({
  serverId: guildId,
  roles,
});

export async function getDiscordServer(): Promise<DiscordServerSettings> {
  const saved = choiceOf(await readDiscordSettings(pool));
  return { ...saved, ...(await asking(() => readServer(saved.serverId))) };
}

const refuse = (code: ErrorReason, message: string) => new BadRequestError(message, { code });

function assertCanGive({ roles }: ServerChoice, options: RoleOptions): void {
  if (!givesRoles(roles)) return;
  const canGive = (roleId: string, to: "sponsors" | "team") =>
    options?.roles.some((role) => role.id === roleId && canGiveDiscordRole(role, to));
  const isReady =
    options && !options.inviteUrl && !options.needsSecret && options.missingRedirect === null;
  const isRepeated =
    new Set(roles.pairs.map((pair) => pair.hackosRoleId)).size < roles.pairs.length;
  if (
    isReady &&
    !isRepeated &&
    (!roles.sponsorRoleId || canGive(roles.sponsorRoleId, "sponsors")) &&
    roles.pairs.every(
      ({ hackosRoleId, discordRoleId }) =>
        canGive(discordRoleId, "team") && options.hackosRoles.some(({ id }) => id === hackosRoleId),
    )
  )
    return;
  throw refuse(ERROR_REASONS.DISCORD_ROLES_REFUSED, "The bot cannot give those roles");
}

/**
 * The commands are in the chosen server. Whether Discord can call this hackOS: campaigns are
 * published without that, but nobody could get a role.
 */
async function moveCommands(from: ServerChoice, to: ServerChoice): Promise<boolean> {
  if (!config.DISCORD_BOT_TOKEN) return false;
  const api = createDiscordApi(discordBot());
  const canCall =
    to.serverId !== null && (await putCommands(api, to.serverId, givesRoles(to.roles)));
  if (!canCall && givesRoles(to.roles)) {
    throw refuse(ERROR_REASONS.DISCORD_CANNOT_REACH, "Discord cannot reach this hackOS");
  }
  if (!from.serverId || from.serverId === to.serverId) return canCall;
  await removeCommands(api, from.serverId).catch((error) => {
    // `api` logs it. A command that stays says that it does not work there.
    if (!(error instanceof SocialProviderError)) throw error;
  });
  return canCall;
}

/** The columns with roles belong to the previous release, and a CHECK ties them to the server. */
const saveServer = (client: Queryable, serverId: string | null) =>
  client.query(
    `INSERT INTO discord_settings (guild_id) VALUES ($1)
     ON CONFLICT (event_key) DO UPDATE
       SET guild_id = excluded.guild_id, sponsor_role_id = NULL, organizer_role_id = NULL,
           organizer_from = '{}'`,
    [serverId],
  );

const isSame = (left: ServerChoice, right: ServerChoice) => isDeepStrictEqual(left, right);

/** #1420, H53: Discord is asked before the transaction, which never waits for it. */
export async function chooseDiscordServer(
  actorId: number,
  { serverId, roles }: ServerChoice,
): Promise<DiscordServerSettings> {
  const chosen: ServerChoice = {
    serverId,
    roles: {
      ...roles,
      pairs: roles.pairs.toSorted((left, right) => left.hackosRoleId - right.hackosRoleId),
    },
  };
  const { bot, roleOptions } = await asking(() => readServer(serverId));
  if (serverId && !bot?.servers.some(({ id }) => id === serverId)) {
    throw refuse(ERROR_REASONS.DISCORD_SERVER_UNKNOWN, "The bot is not in that Discord server");
  }
  const found = choiceOf(await readDiscordSettings(pool));
  const isRepeated = isSame(found, chosen);
  if (isRepeated && !serverId) return { ...chosen, bot, roleOptions };
  assertCanGive(chosen, roleOptions);
  const { sponsorRoleId, pairs } = chosen.roles;
  const given = [
    ...(sponsorRoleId ? [{ hackosRoleId: null, discordRoleId: sponsorRoleId }] : []),
    ...pairs,
  ].flatMap(({ hackosRoleId, discordRoleId }) =>
    (roleOptions?.roles ?? [])
      .filter(({ id }) => id === discordRoleId)
      .map(({ id, name, color }) => ({ hackosRoleId, id, name, color })),
  );
  const answersCommands = await asking(() => moveCommands(found, chosen));
  const nameOf = (list: readonly { id: string; name: string }[] | undefined, id: string | null) =>
    list?.find((one) => one.id === id)?.name ?? id;
  const named = (choice: ServerChoice) => ({
    discordServer: nameOf(bot?.servers, choice.serverId),
    discordSponsorRole: nameOf(roleOptions?.roles, choice.roles.sponsorRoleId),
    discordRolePairs:
      choice.roles.pairs
        .map(({ hackosRoleId, discordRoleId }) => {
          const from = roleOptions?.hackosRoles.find(({ id }) => id === hackosRoleId)?.name;
          return `${from ?? hackosRoleId}: ${nameOf(roleOptions?.roles, discordRoleId)}`;
        })
        .join(", ") || null,
  });
  await withTransaction(async (client) => {
    await lockEventSettings(client);
    const before = choiceOf(await readDiscordSettings(client));
    if (!isSame(before, found)) {
      throw new ConflictError("Somebody else changed the Discord settings at the same time");
    }
    if (isRepeated) return;
    await saveServer(client, serverId);
    await writeRolePairs(client, serverId, given);
    await audit(client, {
      actorId,
      entityType: "discord_settings",
      entityId: "server",
      action: "updated",
      before: named(before),
      after: named(chosen),
    });
  }).catch(async (error) => {
    await moveCommands(chosen, choiceOf(await readDiscordSettings(pool)));
    throw error;
  });
  return { ...chosen, bot, roleOptions: roleOptions && { ...roleOptions, answersCommands } };
}
