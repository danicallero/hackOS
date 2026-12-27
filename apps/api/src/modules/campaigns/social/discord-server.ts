import type { DiscordServerSettings } from "@hackos/shared/campaigns";
import { ERROR_REASONS, type ErrorReason } from "@hackos/shared/error-reasons";
import type { Language } from "@hackos/shared/locale";
import { config } from "../../../config.js";
import { pool, type Queryable, withTransaction } from "../../../db/pool.js";
import { audit } from "../../../lib/audit.js";
import { lockEventSettings } from "../../../lib/event-info.js";
import { BadRequestError, ConflictError } from "../../../runtime/errors.js";
import { normalizeLanguage } from "../../notifications/templates.js";
import {
  type DiscordEditionSettings,
  putButton,
  readDiscordSettings,
  readSponsorOptions,
  receiveButtons,
  removeButton,
  type SponsorSettings,
} from "../discord-sponsors/settings.js";
import { socialUnavailable } from "./channels.js";
import { createDiscordApi, discordAnswers } from "./discord-api.js";
import { BOT_PERMISSIONS } from "./discord-channels.js";
import { discordBot } from "./index.js";
import { SocialProviderError } from "./provider.js";

type ServerChoice = Pick<DiscordServerSettings, "serverId" | "sponsors">;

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
  if (!config.DISCORD_BOT_TOKEN) return { bot: null, sponsorOptions: null };
  const api = createDiscordApi(discordBot());
  const [me, servers] = await Promise.all([
    api.read("read bot", discordAnswers.me, "/users/@me"),
    api.read("list servers", discordAnswers.servers, "/users/@me/guilds"),
  ]);
  const invite = inviteUrl(me.id);
  const isThere = servers.some(({ id }) => id === serverId);
  return {
    bot: { name: me.username, inviteUrl: invite(BOT_PERMISSIONS), servers },
    sponsorOptions: serverId && isThere ? await readSponsorOptions(api, serverId, invite) : null,
  };
}

const choiceOf = ({ guildId, sponsors }: DiscordEditionSettings): ServerChoice => ({
  serverId: guildId,
  sponsors: sponsors && { channelId: sponsors.channelId, roleId: sponsors.roleId },
});

export async function getDiscordServer(): Promise<DiscordServerSettings> {
  const saved = choiceOf(await readDiscordSettings(pool));
  return { ...saved, ...(await asking(() => readServer(saved.serverId))) };
}

const refuse = (code: ErrorReason, message: string) => new BadRequestError(message, { code });

/** The button moves only when its channel does. It is there before anything is saved. */
async function placeButton(
  actorId: number,
  before: DiscordEditionSettings,
  { serverId, sponsors }: ServerChoice,
): Promise<SponsorSettings | null> {
  if (!sponsors) return null;
  const stays = before.guildId === serverId && before.sponsors?.channelId === sponsors?.channelId;
  if (before.sponsors && stays) return { ...before.sponsors, ...sponsors };
  const api = createDiscordApi(discordBot());
  await receiveButtons(api).catch((error) => {
    throw error instanceof SocialProviderError && error.code === "content_rejected"
      ? refuse(ERROR_REASONS.DISCORD_CANNOT_REACH, "Discord cannot reach this hackOS")
      : error;
  });
  const messageId = await putButton(api, sponsors.channelId, await languageOf(actorId));
  return { ...sponsors, messageId };
}

async function languageOf(userId: number): Promise<Language> {
  const { rows } = await pool.query<{ language: string | null }>(
    "SELECT language FROM users WHERE id = $1",
    [userId],
  );
  return normalizeLanguage(rows[0]?.language);
}

const save = (client: Queryable, guildId: string | null, sponsors: SponsorSettings | null) =>
  client.query(
    `INSERT INTO discord_settings
       (guild_id, sponsor_channel_id, sponsor_role_id, sponsor_message_id) VALUES ($1, $2, $3, $4)
     ON CONFLICT (event_key) DO UPDATE
       SET guild_id = excluded.guild_id, sponsor_channel_id = excluded.sponsor_channel_id,
           sponsor_role_id = excluded.sponsor_role_id,
           sponsor_message_id = excluded.sponsor_message_id`,
    [guildId, sponsors?.channelId, sponsors?.roleId, sponsors?.messageId],
  );

/** #1420, H53: Discord is asked before the transaction, which never waits for it. */
export async function chooseDiscordServer(
  actorId: number,
  { serverId, sponsors }: ServerChoice,
): Promise<DiscordServerSettings> {
  const { bot, sponsorOptions } = await asking(() => readServer(serverId));
  if (serverId && !bot?.servers.some(({ id }) => id === serverId)) {
    throw refuse(ERROR_REASONS.DISCORD_SERVER_UNKNOWN, "The bot is not in that Discord server");
  }
  const nameIn = (list: readonly { id: string; name: string }[] | undefined, id?: string | null) =>
    list?.find((one) => one.id === id)?.name ?? id ?? null;
  const { channels, roles, inviteUrl: missesPermission } = sponsorOptions ?? {};
  const isOffered =
    !missesPermission &&
    channels?.some(({ id }) => id === sponsors?.channelId) &&
    roles?.some(({ id }) => id === sponsors?.roleId);
  if (sponsors && !isOffered) {
    throw refuse(
      ERROR_REASONS.DISCORD_SPONSORS_REFUSED,
      "The bot cannot give that role or write in that channel",
    );
  }
  const found = await readDiscordSettings(pool);
  const isSame = JSON.stringify(choiceOf(found)) === JSON.stringify({ serverId, sponsors });
  if (isSame) return { serverId, sponsors, bot, sponsorOptions };
  const placed = await asking(() => placeButton(actorId, found, { serverId, sponsors }));
  const removeUnless = async (kept: SponsorSettings | null, button: SponsorSettings | null) => {
    if (!button || button.messageId === kept?.messageId || !config.DISCORD_BOT_TOKEN) return;
    await removeButton(createDiscordApi(discordBot()), button);
  };
  const named = (choice: ServerChoice) => ({
    discordServer: nameIn(bot?.servers, choice.serverId),
    discordSponsorChannel: nameIn(channels, choice.sponsors?.channelId),
    discordSponsorRole: nameIn(roles, choice.sponsors?.roleId),
  });
  await withTransaction(async (client) => {
    await lockEventSettings(client);
    const before = await readDiscordSettings(client);
    if (JSON.stringify(before) !== JSON.stringify(found)) {
      throw new ConflictError("Somebody else changed the Discord settings at the same time");
    }
    await save(client, serverId, placed);
    await audit(client, {
      actorId,
      entityType: "discord_settings",
      entityId: "server",
      action: "updated",
      before: named(choiceOf(before)),
      after: named({ serverId, sponsors }),
    });
  }).catch(async (error) => {
    await removeUnless(found.sponsors, placed);
    throw error;
  });
  await removeUnless(placed, found.sponsors);
  return { serverId, sponsors, bot, sponsorOptions };
}
