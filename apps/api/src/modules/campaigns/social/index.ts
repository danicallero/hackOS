import type { CampaignNetwork } from "@hackos/shared/campaigns";
import { config } from "../../../config.js";
import { pool, type Queryable } from "../../../db/pool.js";
import { createDiscordProvider } from "./discord.js";
import type { DiscordSettings } from "./discord-api.js";
import { stayOnline } from "./discord-gateway.js";
import {
  type ConfigurationProblem,
  type SocialProvider,
  SocialProviderError,
  type SocialWebhookReader,
} from "./provider.js";
import { createZernioProvider } from "./zernio.js";

function required(variable: NonNullable<ConfigurationProblem["variable"]>): string {
  const value = config[variable];
  if (value) return value;
  throw new SocialProviderError("provider_not_configured", {
    configuration: { variable, problem: "missing" },
  });
}

/**
 * `provider_not_configured` naming the first missing variable. Its profile at Zernio is named after
 * the web address, which a copied key does not change.
 */
export function zernioProvider(): SocialProvider & SocialWebhookReader {
  return createZernioProvider({
    apiUrl: config.ZERNIO_API_URL,
    apiKey: required("ZERNIO_API_KEY"),
    profileId: required("ZERNIO_PROFILE_ID"),
    profileName: new URL(config.WEB_URL).host,
    webhookSecret: config.ZERNIO_WEBHOOK_SECRET,
  });
}

export interface SocialPublisher {
  id: string;
  /** Whose channels these are, so other settings never get a list kept for the previous ones. */
  account: () => string | Promise<string>;
  /** Throws `provider_not_configured` when this deployment or the edition does not use it. */
  connect: () => SocialProvider | Promise<SocialProvider>;
}

const zernio: SocialPublisher = {
  id: "zernio",
  account: () => config.ZERNIO_PROFILE_ID ?? "",
  connect: zernioProvider,
};

/** The deployment's bot, whatever the server. `provider_not_configured` without its token. */
export const discordBot = (): DiscordSettings => ({
  apiUrl: config.DISCORD_API_URL,
  token: required("DISCORD_BOT_TOKEN"),
  webUrl: config.WEB_URL,
});

/** Shows the bot as online until the returned function is called (#1420). */
export const startDiscordPresence = (): (() => Promise<void>) =>
  config.DISCORD_BOT_TOKEN ? stayOnline(discordBot()) : async () => undefined;

/** Discord calls a server a guild. */
export async function readDiscordGuild(db: Queryable): Promise<string | null> {
  const { rows } = await db.query<{ guild_id: string | null }>(
    "SELECT guild_id FROM discord_settings WHERE event_key = current_edition()",
  );
  return rows[0]?.guild_id ?? null;
}

const discord: SocialPublisher = {
  id: "discord",
  account: async () => (await readDiscordGuild(pool)) ?? "",
  async connect() {
    const bot = discordBot();
    const guildId = await readDiscordGuild(pool);
    if (guildId) return createDiscordProvider({ ...bot, guildId });
    throw new SocialProviderError("provider_not_configured", {
      configuration: { problem: "server_not_chosen" },
    });
  },
};

/** Each network has one publisher, so a post can never go out through two (#1420). */
export const PUBLISHER_OF: Record<CampaignNetwork, SocialPublisher> = {
  instagram: zernio,
  linkedin: zernio,
  x: zernio,
  discord,
};

export const socialProvider = async (network: CampaignNetwork): Promise<SocialProvider> =>
  PUBLISHER_OF[network].connect();
