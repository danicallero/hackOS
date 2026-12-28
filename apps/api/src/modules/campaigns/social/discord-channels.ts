import type { CampaignChannel } from "@hackos/shared/campaigns";
import {
  type DiscordApi,
  type DiscordChannel,
  type DiscordRole,
  discordAnswers,
} from "./discord-api.js";
import { SocialProviderError } from "./provider.js";

/** https://docs.discord.com/developers/topics/permissions */
export const ADMINISTRATOR = 1n << 3n;
const VIEW_CHANNEL = 1n << 10n;
const SEND_MESSAGES = 1n << 11n;
/** Without it Discord shows a link without its preview. */
const EMBED_LINKS = 1n << 14n;
const ATTACH_FILES = 1n << 15n;
/** Without it a search answers an empty list, which would read as "it was not published". */
const READ_MESSAGE_HISTORY = 1n << 16n;
/** With it the bot can notify everyone and the roles that are not open to mentions. */
const MENTION_EVERYONE = 1n << 17n;
export const MANAGE_ROLES = 1n << 28n;
const MANAGE_THREADS = 1n << 34n;

const TO_PUBLISH = SEND_MESSAGES | ATTACH_FILES | READ_MESSAGE_HISTORY;
/** What the invitation asks for. */
export const BOT_PERMISSIONS = VIEW_CHANNEL | TO_PUBLISH | EMBED_LINKS | MENTION_EVERYONE;

const has = (permissions: bigint, wanted: bigint) => (permissions & wanted) === wanted;

/** Of the whole server: an administrator can do everything. */
export const canInServer = (permissions: bigint, wanted: bigint): boolean =>
  has(permissions, ADMINISTRATOR) || has(permissions, wanted);

/** https://docs.discord.com/developers/resources/channel#channel-object-channel-types */
const TEXT = 0;
const CATEGORY = 4;
const ANNOUNCEMENT = 5;
const FORUM = 15;
const PUBLISHABLE = [TEXT, ANNOUNCEMENT, FORUM];
const REQUIRE_TAG = 1 << 4;

interface Bot {
  id: string;
  guildId: string;
  roleIds: ReadonlySet<string>;
  /** Of all its roles together, before what each channel changes. */
  permissions: bigint;
  serverRoles: readonly DiscordRole[];
}

/** In the order Discord documents: everyone, then the roles together, then the bot itself. */
function permissionsIn({ permission_overwrites: overwrites }: DiscordChannel, bot: Bot): bigint {
  if (has(bot.permissions, ADMINISTRATOR)) return -1n;
  const steps = [
    overwrites.filter(({ id }) => id === bot.guildId),
    overwrites.filter(({ id }) => bot.roleIds.has(id)),
    overwrites.filter(({ id }) => id === bot.id),
  ];
  return steps.reduce((permissions, step) => {
    const denied = step.reduce((bits, { deny }) => bits | BigInt(deny), 0n);
    const allowed = step.reduce((bits, { allow }) => bits | BigInt(allow), 0n);
    return (permissions & ~denied) | allowed;
  }, bot.permissions);
}

export async function readBot(api: DiscordApi, guildId: string): Promise<Bot> {
  const { id } = await api.read("read bot", discordAnswers.me, "/users/@me");
  const [member, roles] = await Promise.all([
    api.read("read member", discordAnswers.member, `/guilds/${guildId}/members/${id}`),
    api.read("read roles", discordAnswers.roles, `/guilds/${guildId}/roles`),
  ]);
  const roleIds = new Set(member.roles);
  const permissions = roles
    .filter((role) => role.id === guildId || roleIds.has(role.id))
    .reduce((bits, role) => bits | BigInt(role.permissions), 0n);
  return { id, guildId, roleIds, permissions, serverRoles: roles };
}

/** As Discord shows them: the ones outside a category first. */
function inOrder(channels: readonly DiscordChannel[]): DiscordChannel[] {
  const place = new Map(channels.map(({ id, position }) => [id, position]));
  const ofCategory = ({ parent_id: parent }: DiscordChannel) =>
    parent ? (place.get(parent) ?? 0) : -1;
  return [...channels].sort(
    (left, right) => ofCategory(left) - ofCategory(right) || left.position - right.position,
  );
}

/** Two channels can have the same name, and then only their category tells them apart. */
function nameOf(channel: DiscordChannel, channels: readonly DiscordChannel[]): string {
  const isRepeated = channels.some(({ id, name }) => id !== channel.id && name === channel.name);
  const category = channels.find(({ id }) => id === channel.parent_id);
  return isRepeated && category ? `#${channel.name} (${category.name})` : `#${channel.name}`;
}

/** Discord refuses the whole post for a moderated tag that the bot may not use. */
function forumOf(
  { type, flags, available_tags: tags }: DiscordChannel,
  permissions: bigint,
): Pick<CampaignChannel, "forum"> {
  if (type !== FORUM) return {};
  const usable = tags.filter(({ moderated }) => !moderated || has(permissions, MANAGE_THREADS));
  return {
    forum: {
      tags: usable.map(({ id, name }) => ({ id, name })),
      needsTag: (flags & REQUIRE_TAG) !== 0,
    },
  };
}

/**
 * As Discord orders them. The role with the id of the server is everyone. It is not offered as
 * one more: `canNotifyAll` says whether it can be chosen.
 */
function rolesOf(
  { guildId, serverRoles }: Bot,
  permissions: bigint,
): Pick<CampaignChannel, "roles" | "canNotifyAll"> {
  const canNotifyAll = has(permissions, MENTION_EVERYONE);
  const roles = serverRoles
    .filter(({ id, managed }) => id !== guildId && !managed)
    .filter(({ mentionable }) => mentionable || canNotifyAll)
    .sort((left, right) => right.position - left.position)
    .map(({ id, name }) => ({ id, name }));
  return { canNotifyAll, ...(roles.length > 0 && { roles }) };
}

/**
 * The text and announcement channels and the forums the bot can see. One where it cannot write is
 * listed all the same, because in an announcement channel that is the usual oversight.
 */
export async function readDiscordChannels(
  api: DiscordApi,
  guildId: string,
): Promise<{ botId: string | null; channels: CampaignChannel[] }> {
  try {
    const [bot, found] = await Promise.all([
      readBot(api, guildId),
      api.read("list channels", discordAnswers.channels, `/guilds/${guildId}/channels`),
    ]);
    const writable = found.filter(({ type }) => PUBLISHABLE.includes(type));
    const categories = found.filter(({ type }) => type === CATEGORY);
    const channels = inOrder([...writable, ...categories])
      .filter(({ type }) => type !== CATEGORY)
      .map((channel) => ({ channel, permissions: permissionsIn(channel, bot) }))
      .filter(({ permissions }) => has(permissions, VIEW_CHANNEL))
      .map(({ channel, permissions }) => ({
        id: channel.id,
        network: "discord" as const,
        name: nameOf(channel, [...writable, ...categories]),
        status: has(permissions, TO_PUBLISH)
          ? ("connected" as const)
          : ("needs_reconnection" as const),
        ...forumOf(channel, permissions),
        ...rolesOf(bot, permissions),
      }));
    return { botId: bot.id, channels };
  } catch (error) {
    // The bot is not in the server any more, so none of its channels can be used.
    if (error instanceof SocialProviderError && error.code === "channel_disconnected") {
      return { botId: null, channels: [] };
    }
    throw error;
  }
}
