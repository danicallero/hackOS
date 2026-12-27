import type { DiscordServerSettings } from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import { withoutTrailingSlashes } from "@hackos/shared/url";
import { config } from "../../../config.js";
import type { Queryable } from "../../../db/pool.js";
import { translateEmail } from "../../../lib/i18n.js";
import { type DiscordApi, type DiscordRole, discordAnswers } from "../social/discord-api.js";
import {
  BOT_PERMISSIONS,
  canInServer,
  MANAGE_ROLES,
  readBot,
  readDiscordChannels,
} from "../social/discord-channels.js";
import { SocialProviderError } from "../social/provider.js";

export const SPONSOR_BUTTON = "hackos:sponsor";

export interface SponsorSettings {
  channelId: string;
  roleId: string;
  messageId: string;
}

export interface DiscordEditionSettings {
  guildId: string | null;
  sponsors: SponsorSettings | null;
}

export async function readDiscordSettings(db: Queryable): Promise<DiscordEditionSettings> {
  const { rows } = await db.query<{
    guild_id: string | null;
    channel_id: string | null;
    role_id: string | null;
    message_id: string | null;
  }>(
    `SELECT guild_id, sponsor_channel_id AS channel_id, sponsor_role_id AS role_id,
            sponsor_message_id AS message_id
       FROM discord_settings WHERE event_key = current_edition()`,
  );
  const { guild_id: guildId = null, channel_id, role_id, message_id } = rows[0] ?? {};
  const isOn = channel_id && role_id && message_id;
  return {
    guildId,
    sponsors: isOn ? { channelId: channel_id, roleId: role_id, messageId: message_id } : null,
  };
}

type SponsorOptions = NonNullable<DiscordServerSettings["sponsorOptions"]>;

/** Highest first. Discord puts new roles in the same position, and there the oldest one is above. */
const byRank = (left: DiscordRole, right: DiscordRole) =>
  right.position - left.position || (BigInt(left.id) < BigInt(right.id) ? -1 : 1);

/** Only what works: a channel the bot can write in, and a role that it can give and gives no power. */
export async function readSponsorOptions(
  api: DiscordApi,
  guildId: string,
  inviteUrl: (permissions: bigint) => string,
): Promise<SponsorOptions> {
  const [bot, { channels }] = await Promise.all([
    readBot(api, guildId),
    readDiscordChannels(api, guildId),
  ]);
  const canGive = canInServer(bot.permissions, MANAGE_ROLES);
  const highest = bot.serverRoles.filter(({ id }) => bot.roleIds.has(id)).sort(byRank)[0];
  const canReach = (role: DiscordRole) => highest !== undefined && byRank(highest, role) < 0;
  return {
    channels: channels
      .filter(({ status, forum }) => status === "connected" && !forum)
      .map(({ id, name }) => ({ id, name })),
    roles: bot.serverRoles
      .filter((role) => role.id !== guildId && !role.managed && canReach(role))
      .filter(({ permissions }) => !givesPower(BigInt(permissions)))
      .sort(byRank)
      .map(({ id, name }) => ({ id, name })),
    inviteUrl: canGive ? null : inviteUrl(BOT_PERMISSIONS | MANAGE_ROLES),
  };
}

/**
 * Administrator, kick, ban, manage channels, server, messages, nicknames, roles and webhooks, and
 * time out. Whoever represents a company gets this role by themselves, so it cannot run the server.
 */
const POWERS = [3n, 1n, 2n, 4n, 5n, 13n, 27n, 28n, 29n, 40n].map((bit) => 1n << bit);

const givesPower = (permissions: bigint) => POWERS.some((power) => (permissions & power) !== 0n);

/** Where Discord tells hackOS that somebody pressed the button. */
const interactionsUrl = () =>
  `${withoutTrailingSlashes(config.BETTER_AUTH_URL)}/api/discord/interactions`;

/** Discord calls that address before it accepts it, so an unreachable hackOS is found out here. */
export async function receiveButtons(api: DiscordApi): Promise<void> {
  const app = await api.read("read application", discordAnswers.application, "/applications/@me");
  const url = interactionsUrl();
  if (app.interactions_endpoint_url === url) return;
  await api.change("set interactions address", "PATCH", "/applications/@me", {
    interactions_endpoint_url: url,
  });
}

const button = (label: string) => ({
  type: 1,
  components: [{ type: 2, style: 1, label, custom_id: SPONSOR_BUTTON }],
});

/** Returns the id of the message, which stays in the channel for whoever comes. */
export async function putButton(
  api: DiscordApi,
  channelId: string,
  language: Language,
): Promise<string> {
  const { id } = await api.send(`/channels/${channelId}/messages`, {
    content: translateEmail("discord.sponsorInvitation", language, {}),
    components: [button(translateEmail("discord.sponsorButton", language, {}))],
    allowed_mentions: { parse: [] },
  });
  return id;
}

export async function removeButton(
  api: DiscordApi,
  { channelId, messageId }: SponsorSettings,
): Promise<void> {
  await api
    .remove("remove button", `/channels/${channelId}/messages/${messageId}`)
    .catch((error) => {
      // `api` logs it. A button that stays there answers for the settings of the moment.
      if (!(error instanceof SocialProviderError)) throw error;
    });
}
