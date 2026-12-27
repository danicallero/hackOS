import type { DiscordServerSettings } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { config } from "../../../config.js";
import { pool, type Queryable, withTransaction } from "../../../db/pool.js";
import { audit } from "../../../lib/audit.js";
import { lockEventSettings } from "../../../lib/event-info.js";
import { BadRequestError } from "../../../runtime/errors.js";
import { socialUnavailable } from "./channels.js";
import { createDiscordApi, discordAnswers } from "./discord-api.js";
import { BOT_PERMISSIONS } from "./discord-channels.js";
import { discordBot, readDiscordGuild } from "./index.js";
import { SocialProviderError } from "./provider.js";

function inviteUrl(botId: string): string {
  const query = new URLSearchParams({
    client_id: botId,
    scope: "bot",
    permissions: BOT_PERMISSIONS.toString(),
  });
  return `https://discord.com/oauth2/authorize?${query}`;
}

async function readBot(): Promise<DiscordServerSettings["bot"]> {
  if (!config.DISCORD_BOT_TOKEN) return null;
  try {
    const api = createDiscordApi(discordBot());
    const [me, servers] = await Promise.all([
      api.read("read bot", discordAnswers.me, "/users/@me"),
      api.read("list servers", discordAnswers.servers, "/users/@me/guilds"),
    ]);
    return { name: me.username, inviteUrl: inviteUrl(me.id), servers };
  } catch (error) {
    throw error instanceof SocialProviderError ? socialUnavailable(error) : error;
  }
}

export async function getDiscordServer(): Promise<DiscordServerSettings> {
  const [serverId, bot] = await Promise.all([readDiscordGuild(pool), readBot()]);
  return { serverId, bot };
}

async function saveGuild(db: Queryable, guildId: string | null): Promise<void> {
  await db.query(
    `INSERT INTO discord_settings (guild_id) VALUES ($1)
     ON CONFLICT (event_key) DO UPDATE SET guild_id = excluded.guild_id`,
    [guildId],
  );
}

/** #1420, H53: Discord is asked before the transaction, which never waits for it. */
export async function chooseDiscordServer(
  actorId: number,
  serverId: string | null,
): Promise<DiscordServerSettings> {
  const bot = await readBot();
  if (serverId && !bot?.servers.some(({ id }) => id === serverId)) {
    throw new BadRequestError("The bot is not in that Discord server", {
      code: ERROR_REASONS.DISCORD_SERVER_UNKNOWN,
    });
  }
  const nameOf = (id: string | null) => bot?.servers.find((server) => server.id === id)?.name ?? id;
  await withTransaction(async (client) => {
    await lockEventSettings(client);
    const before = await readDiscordGuild(client);
    if (before === serverId) return;
    await saveGuild(client, serverId);
    await audit(client, {
      actorId,
      entityType: "discord_settings",
      entityId: "server",
      action: "updated",
      before: { discordServer: nameOf(before) },
      after: { discordServer: nameOf(serverId) },
    });
  });
  return { serverId, bot };
}
