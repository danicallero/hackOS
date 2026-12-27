import type { DiscordPerson } from "@hackos/shared/campaigns";
import type { z } from "zod";
import { pool } from "../../../db/pool.js";
import { isSyntheticOperator } from "../../../lib/fixture-subject-scope.js";
import { socialUnavailable } from "./channels.js";
import { createDiscordApi, type DiscordApi, discordAnswers } from "./discord-api.js";
import { discordBot, readDiscordGuild } from "./index.js";
import { SocialProviderError } from "./provider.js";

const MAX_FOUND = 20;

const personOf = ({ user, nick }: z.infer<typeof discordAnswers.person>): DiscordPerson => ({
  ...{ id: user.id, username: user.username },
  name: nick ?? user.global_name ?? user.username,
});

/** Runs `ask` against the edition's server, with the 503 that says what is missing or failed. */
async function inServer<T>(ask: (api: DiscordApi, path: string) => Promise<T>): Promise<T> {
  try {
    const bot = discordBot();
    const guildId = await readDiscordGuild(pool);
    if (!guildId) {
      throw new SocialProviderError("provider_not_configured", {
        configuration: { problem: "server_not_chosen" },
      });
    }
    return await ask(createDiscordApi(bot), `/guilds/${guildId}/members`);
  } catch (error) {
    throw error instanceof SocialProviderError ? socialUnavailable(error) : error;
  }
}

/** Discord looks at how the username and the server's own name start. H54: none for a review account. */
export async function searchDiscordPeople(
  actorId: number,
  query: string,
): Promise<{ items: DiscordPerson[] }> {
  if (await isSyntheticOperator(pool, actorId)) return { items: [] };
  const search = new URLSearchParams({ query, limit: String(MAX_FOUND) });
  const found = await inServer((api, path) =>
    api.read("search people", discordAnswers.people, `${path}/search?${search}`),
  );
  return { items: found.filter(({ user }) => !user.bot).map(personOf) };
}

/** Null when nobody in the server has that id. */
export async function findDiscordPerson(id: string): Promise<DiscordPerson | null> {
  return inServer(async (api, path) => {
    try {
      return personOf(await api.read("read person", discordAnswers.person, `${path}/${id}`));
    } catch (error) {
      if (error instanceof SocialProviderError && error.code === "channel_disconnected")
        return null;
      throw error;
    }
  });
}
