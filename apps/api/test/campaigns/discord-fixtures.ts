import { afterAll, beforeAll, beforeEach, vi } from "vitest";
import { config } from "../../src/config.js";
import { pool } from "../../src/db/pool.js";
import { invalidateSharedCache } from "../../src/lib/shared-cache.js";
import { FAKE_GUILD, FAKE_TOKEN, FakeDiscord } from "./fake-discord.js";

export const chooseGuild = (guildId: string | null) =>
  pool.query(
    `INSERT INTO discord_settings (guild_id) VALUES ($1)
     ON CONFLICT (event_key) DO UPDATE SET guild_id = excluded.guild_id`,
    [guildId],
  );

/** The deployment's bot in one server, which the edition has chosen. */
export function useFakeDiscord(): FakeDiscord {
  const fake = new FakeDiscord();
  beforeAll(() => fake.start());
  afterAll(() => fake.stop());
  beforeEach(async () => {
    fake.reset();
    await invalidateSharedCache("social-channels");
    config.DISCORD_API_URL = fake.url;
    config.DISCORD_BOT_TOKEN = FAKE_TOKEN;
    await chooseGuild(FAKE_GUILD.id);
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    return () => {
      config.DISCORD_BOT_TOKEN = undefined;
      logged.mockRestore();
    };
  });
  return fake;
}
