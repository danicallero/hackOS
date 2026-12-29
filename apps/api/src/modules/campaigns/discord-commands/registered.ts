import { translateEmail } from "../../../lib/i18n.js";
import { interactionsUrl, readApplication } from "../discord-roles/settings.js";
import type { DiscordApi } from "../social/discord-api.js";
import { SocialProviderError } from "../social/provider.js";

const inSpanish = <T>(text: T) => ({ "es-ES": text, "es-419": text });

/** Discord has no Galician. */
const named = (name: string, spanish: string, description: string) => ({
  ...{ name, name_localizations: inSpanish(spanish) },
  description: translateEmail(`discord.${description}`, "en", {}),
  description_localizations: inSpanish(translateEmail(`discord.${description}`, "es", {})),
});

export const COMMANDS = {
  role: "role",
  schedule: "schedule",
  queue: "queue",
  challenge: "challenge",
} as const;

/** https://docs.discord.com/developers/interactions/application-commands */
const listOf = (canLink: boolean): object[] => [
  { type: 1, ...named(COMMANDS.schedule, "horario", "scheduleCommand") },
  {
    ...{ type: 1, ...named(COMMANDS.challenge, "reto", "challengeCommand") },
    options: [
      {
        ...{ type: 3, required: true, autocomplete: true },
        ...named("challenge", "reto", "challengeOption"),
      },
    ],
  },
  ...(canLink
    ? [
        { type: 1, ...named(COMMANDS.role, "rol", "roleCommand") },
        { type: 1, ...named(COMMANDS.queue, "cola", "queueCommand") },
      ]
    : []),
];

/**
 * Discord calls that address before it accepts it, so an unreachable hackOS is found out here:
 * false then. `canLink`: a queue belongs to somebody, and the page of the link is only open while roles are given.
 */
export async function putCommands(
  api: DiscordApi,
  guildId: string,
  canLink: boolean,
): Promise<boolean> {
  const application = await readApplication(api);
  const url = interactionsUrl();
  if (application.interactions_endpoint_url !== url) {
    try {
      await api.change("set interactions address", "PATCH", "/applications/@me", {
        interactions_endpoint_url: url,
      });
    } catch (error) {
      if (error instanceof SocialProviderError && error.code === "content_rejected") return false;
      throw error;
    }
  }
  await setCommands(api, application.id, guildId, listOf(canLink));
  return true;
}

export async function removeCommands(api: DiscordApi, guildId: string): Promise<void> {
  const { id } = await readApplication(api);
  await setCommands(api, id, guildId, []);
}

const setCommands = (api: DiscordApi, applicationId: string, guildId: string, list: object[]) =>
  api.change(
    "set commands",
    "PUT",
    `/applications/${applicationId}/guilds/${guildId}/commands`,
    list,
  );
