import type { DiscordRoleSettings, DiscordServerSettings } from "@hackos/shared/campaigns";
import { withoutTrailingSlashes } from "@hackos/shared/url";
import { config } from "../../../config.js";
import { pool, type Queryable } from "../../../db/pool.js";
import { translateEmail } from "../../../lib/i18n.js";
import { REVIEW_FIXTURE_ROLES } from "../../access/review-fixture-roles.js";
import { type DiscordApi, type DiscordRole, discordAnswers } from "../social/discord-api.js";
import {
  ADMINISTRATOR,
  BOT_PERMISSIONS,
  canInServer,
  MANAGE_ROLES,
  readBot,
} from "../social/discord-channels.js";

export interface DiscordEditionSettings {
  guildId: string | null;
  roles: DiscordRoleSettings;
}

const NO_ROLES: DiscordRoleSettings = {
  sponsorRoleId: null,
  organizerRoleId: null,
  organizerFrom: [],
};

export const givesRoles = ({ sponsorRoleId, organizerRoleId }: DiscordRoleSettings): boolean =>
  sponsorRoleId !== null || organizerRoleId !== null;

export async function readDiscordSettings(db: Queryable): Promise<DiscordEditionSettings> {
  const { rows } = await db.query<DiscordRoleSettings & { guildId: string | null }>(
    `SELECT guild_id AS "guildId", sponsor_role_id AS "sponsorRoleId",
            organizer_role_id AS "organizerRoleId", organizer_from AS "organizerFrom"
       FROM discord_settings WHERE event_key = current_edition()`,
  );
  if (!rows[0]) return { guildId: null, roles: NO_ROLES };
  const { guildId, ...roles } = rows[0];
  return { guildId, roles };
}

/** Where the command leads, and where Discord sends the person back after they sign in there. */
export const discordPageUrl = () => `${withoutTrailingSlashes(config.WEB_URL)}/discord-role`;

export const readApplication = (api: DiscordApi) =>
  api.read("read application", discordAnswers.application, "/applications/@me");

/** Highest first. Discord puts new roles in the same position, and there the oldest one is above. */
const byRank = (left: DiscordRole, right: DiscordRole) =>
  right.position - left.position || (BigInt(left.id) < BigInt(right.id) ? -1 : 1);

/**
 * Kick, ban, manage channels, server, messages, nicknames, roles, webhooks and threads, mute, deafen
 * and move people in voice, time out, and notify everyone. A company chooses who represents it, so
 * the role of the sponsors cannot run the server.
 */
const POWERS = [1n, 2n, 4n, 5n, 13n, 17n, 22n, 23n, 24n, 27n, 28n, 29n, 34n, 40n].map(
  (bit) => 1n << bit,
);

function problemOf(role: DiscordRole, highest: DiscordRole | undefined) {
  const permissions = BigInt(role.permissions);
  if (!highest || byRank(highest, role) >= 0) return "above_bot";
  if ((permissions & ADMINISTRATOR) !== 0n) return "administrator";
  return POWERS.some((power) => (permissions & power) !== 0n) ? "powerful" : null;
}

async function readOrganizerRoles(): Promise<{ id: number; name: string }[]> {
  const { rows } = await pool.query<{ id: number; name: string }>(
    `SELECT id, name FROM roles WHERE deleted_at IS NULL AND name <> ALL($1::text[])
      ORDER BY position DESC, id`,
    [Object.values(REVIEW_FIXTURE_ROLES).map(({ name }) => name)],
  );
  return rows;
}

/** What can be chosen in the server, and what is missing before it works. */
export async function readRoleOptions(
  api: DiscordApi,
  guildId: string,
  inviteUrl: (permissions: bigint) => string,
): Promise<NonNullable<DiscordServerSettings["roleOptions"]>> {
  const [bot, { redirect_uris: redirects }, organizerFrom] = await Promise.all([
    readBot(api, guildId),
    readApplication(api),
    readOrganizerRoles(),
  ]);
  const highest = bot.serverRoles.filter(({ id }) => bot.roleIds.has(id)).sort(byRank)[0];
  const pageUrl = discordPageUrl();
  return {
    roles: bot.serverRoles
      .filter((role) => role.id !== guildId && !role.managed)
      .sort(byRank)
      .map((role) => ({ id: role.id, name: role.name, problem: problemOf(role, highest) })),
    organizerFrom,
    inviteUrl: canInServer(bot.permissions, MANAGE_ROLES)
      ? null
      : inviteUrl(BOT_PERMISSIONS | MANAGE_ROLES),
    needsSecret: !config.DISCORD_CLIENT_SECRET,
    missingRedirect: redirects.includes(pageUrl) ? null : pageUrl,
  };
}

/** https://docs.discord.com/developers/interactions/application-commands */
export const COMMAND = "role";
const inSpanish = <T>(text: T) => ({ "es-ES": text, "es-419": text });
const command = () => ({
  ...{ type: 1, name: COMMAND, name_localizations: inSpanish("rol") },
  description: translateEmail("discord.roleCommand", "en", {}),
  description_localizations: inSpanish(translateEmail("discord.roleCommand", "es", {})),
});

/** Where Discord tells hackOS that somebody used the command. */
const interactionsUrl = () =>
  `${withoutTrailingSlashes(config.BETTER_AUTH_URL)}/api/discord/interactions`;

/** Discord calls that address before it accepts it, so an unreachable hackOS is found out here. */
export async function putCommand(api: DiscordApi, guildId: string): Promise<void> {
  const application = await readApplication(api);
  const url = interactionsUrl();
  if (application.interactions_endpoint_url !== url) {
    await api.change("set interactions address", "PATCH", "/applications/@me", {
      interactions_endpoint_url: url,
    });
  }
  await setCommands(api, application.id, guildId, [command()]);
}

export async function removeCommand(api: DiscordApi, guildId: string): Promise<void> {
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
