import { canGiveDiscordRole, type DiscordServerSettings } from "@hackos/shared/campaigns";
import { ERROR_REASONS, type ErrorReason } from "@hackos/shared/error-reasons";
import { config } from "../../../config.js";
import { pool, type Queryable, withTransaction } from "../../../db/pool.js";
import { audit } from "../../../lib/audit.js";
import { lockEventSettings } from "../../../lib/event-info.js";
import { BadRequestError, ConflictError } from "../../../runtime/errors.js";
import {
  type DiscordEditionSettings,
  givesRoles,
  putCommand,
  readDiscordSettings,
  readRoleOptions,
  removeCommand,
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
  const { sponsorRoleId, organizerRoleId, organizerFrom } = roles;
  const isGiven = (roleId: string | null, kind: "sponsor" | "organizer") =>
    !roleId || options?.roles.some((role) => role.id === roleId && canGiveDiscordRole(role, kind));
  const isReady =
    options && !options.inviteUrl && !options.needsSecret && options.missingRedirect === null;
  const isWhole =
    sponsorRoleId !== organizerRoleId &&
    (organizerRoleId !== null) === organizerFrom.length > 0 &&
    organizerFrom.every((id) => options?.organizerFrom.some((role) => role.id === id));
  if (
    isReady &&
    isWhole &&
    isGiven(sponsorRoleId, "sponsor") &&
    isGiven(organizerRoleId, "organizer")
  )
    return;
  throw refuse(ERROR_REASONS.DISCORD_ROLES_REFUSED, "The bot cannot give those roles");
}

/** The command is in the server while the edition gives roles there. */
async function moveCommand(from: ServerChoice, to: ServerChoice): Promise<void> {
  if (!config.DISCORD_BOT_TOKEN) return;
  const api = createDiscordApi(discordBot());
  if (to.serverId && givesRoles(to.roles)) {
    await putCommand(api, to.serverId).catch((error) => {
      throw error instanceof SocialProviderError && error.code === "content_rejected"
        ? refuse(ERROR_REASONS.DISCORD_CANNOT_REACH, "Discord cannot reach this hackOS")
        : error;
    });
    if (from.serverId === to.serverId) return;
  }
  if (!from.serverId || !givesRoles(from.roles)) return;
  await removeCommand(api, from.serverId).catch((error) => {
    // `api` logs it. A command that stays says that the event gives no roles.
    if (!(error instanceof SocialProviderError)) throw error;
  });
}

const save = (client: Queryable, { serverId, roles }: ServerChoice) =>
  client.query(
    `INSERT INTO discord_settings (guild_id, sponsor_role_id, organizer_role_id, organizer_from)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (event_key) DO UPDATE
       SET guild_id = excluded.guild_id, sponsor_role_id = excluded.sponsor_role_id,
           organizer_role_id = excluded.organizer_role_id, organizer_from = excluded.organizer_from`,
    [serverId, roles.sponsorRoleId, roles.organizerRoleId, roles.organizerFrom],
  );

const isSame = (left: ServerChoice, right: ServerChoice) =>
  JSON.stringify(left) === JSON.stringify(right);

/** #1420, H53: Discord is asked before the transaction, which never waits for it. */
export async function chooseDiscordServer(
  actorId: number,
  { serverId, roles }: ServerChoice,
): Promise<DiscordServerSettings> {
  const chosen: ServerChoice = {
    serverId,
    roles: { ...roles, organizerFrom: [...new Set(roles.organizerFrom)].sort((a, b) => a - b) },
  };
  const { bot, roleOptions } = await asking(() => readServer(serverId));
  if (serverId && !bot?.servers.some(({ id }) => id === serverId)) {
    throw refuse(ERROR_REASONS.DISCORD_SERVER_UNKNOWN, "The bot is not in that Discord server");
  }
  const found = choiceOf(await readDiscordSettings(pool));
  const result = { ...chosen, bot, roleOptions };
  const isRepeated = isSame(found, chosen);
  if (isRepeated && !givesRoles(chosen.roles)) return result;
  assertCanGive(chosen, roleOptions);
  await asking(() => moveCommand(found, chosen));
  const nameOf = (list: readonly { id: string; name: string }[] | undefined, id: string | null) =>
    list?.find((one) => one.id === id)?.name ?? id;
  const named = (choice: ServerChoice) => ({
    discordServer: nameOf(bot?.servers, choice.serverId),
    discordSponsorRole: nameOf(roleOptions?.roles, choice.roles.sponsorRoleId),
    discordOrganizerRole: nameOf(roleOptions?.roles, choice.roles.organizerRoleId),
    discordOrganizerFrom:
      choice.roles.organizerFrom
        .map((id) => roleOptions?.organizerFrom.find((role) => role.id === id)?.name ?? id)
        .join(", ") || null,
  });
  await withTransaction(async (client) => {
    await lockEventSettings(client);
    const before = choiceOf(await readDiscordSettings(client));
    if (!isSame(before, found)) {
      throw new ConflictError("Somebody else changed the Discord settings at the same time");
    }
    if (isRepeated) return;
    await save(client, chosen);
    await audit(client, {
      actorId,
      entityType: "discord_settings",
      entityId: "server",
      action: "updated",
      before: named(before),
      after: named(chosen),
    });
  }).catch(async (error) => {
    await moveCommand(chosen, choiceOf(await readDiscordSettings(pool)));
    throw error;
  });
  return result;
}
