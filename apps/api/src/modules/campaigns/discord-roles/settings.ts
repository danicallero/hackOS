import type {
  DiscordRoleOption,
  DiscordRoleSettings,
  DiscordServerSettings,
} from "@hackos/shared/campaigns";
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

export const givesRoles = ({ sponsorRoleId, pairs }: DiscordRoleSettings): boolean =>
  sponsorRoleId !== null || pairs.length > 0;

export async function readDiscordSettings(db: Queryable): Promise<DiscordEditionSettings> {
  const { rows } = await db.query<DiscordEditionSettings>(
    `SELECT (SELECT guild_id FROM discord_settings WHERE event_key = current_edition()) AS "guildId",
            jsonb_build_object(
              'sponsorRoleId', max(p.role_id) FILTER (WHERE p.hackos_role_id IS NULL),
              'pairs', coalesce(
                jsonb_agg(
                  jsonb_build_object('hackosRoleId', r.id, 'discordRoleId', p.role_id) ORDER BY r.id
                ) FILTER (WHERE r.id IS NOT NULL), '[]')) AS roles
       FROM discord_role_pairs p
       LEFT JOIN roles r ON r.id = p.hackos_role_id AND r.deleted_at IS NULL
      WHERE p.event_key = current_edition() AND p.is_on`,
  );
  return rows[0] as DiscordEditionSettings;
}

export interface ChosenRole extends Pick<DiscordRoleOption, "id" | "name" | "color"> {
  /** Null for the sponsors. */
  hackosRoleId: number | null;
}

/** A role that is turned off stays, so who has it keeps it; choosing another one replaces it. */
export async function writeRolePairs(
  client: Queryable,
  guildId: string | null,
  chosen: readonly ChosenRole[],
): Promise<void> {
  await client.query(
    `UPDATE discord_role_pairs SET is_on = false
      WHERE event_key = current_edition()
        AND coalesce(hackos_role_id, 0) <> ALL ($1::int[])`,
    [chosen.map(({ hackosRoleId }) => hackosRoleId ?? 0)],
  );
  await client.query(
    `INSERT INTO discord_role_pairs (hackos_role_id, guild_id, role_id, role_name, role_color)
     SELECT "hackosRoleId", $1, id, name, color
       FROM jsonb_to_recordset($2::jsonb) AS c ("hackosRoleId" int, id text, name text, color text)
     ON CONFLICT (event_key, hackos_role_id) DO UPDATE
       SET guild_id = excluded.guild_id, role_id = excluded.role_id, is_on = true,
           role_name = excluded.role_name, role_color = excluded.role_color`,
    [guildId, JSON.stringify(chosen)],
  );
}

/** Discord uses 0 for a role without a color. */
const colorOf = ({ color }: DiscordRole) =>
  color === 0 ? null : `#${color.toString(16).padStart(6, "0")}`;

/** Somebody can rename or repaint a role in Discord at any moment. */
export async function refreshRoleNames(api: DiscordApi, guildId: string): Promise<void> {
  const { serverRoles } = await readBot(api, guildId);
  await pool.query(
    `UPDATE discord_role_pairs p SET role_name = c.name, role_color = c.color
       FROM jsonb_to_recordset($2::jsonb) AS c (id text, name text, color text)
      WHERE p.event_key = current_edition() AND p.guild_id = $1 AND p.role_id = c.id
        AND (p.role_name, p.role_color) IS DISTINCT FROM (c.name, c.color)`,
    [guildId, JSON.stringify(serverRoles.map((role) => ({ ...role, color: colorOf(role) })))],
  );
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

/** Without the one of sponsors: representing a company is what gives them their role. */
async function readHackosRoles(): Promise<{ id: number; name: string }[]> {
  const { rows } = await pool.query<{ id: number; name: string }>(
    `SELECT id, name FROM roles WHERE deleted_at IS NULL AND name <> ALL($1::text[])
        AND seed_key IS DISTINCT FROM 'sponsor'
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
  const [bot, { redirect_uris: redirects }, hackosRoles] = await Promise.all([
    readBot(api, guildId),
    readApplication(api),
    readHackosRoles(),
  ]);
  const highest = bot.serverRoles.filter(({ id }) => bot.roleIds.has(id)).sort(byRank)[0];
  const pageUrl = discordPageUrl();
  return {
    roles: bot.serverRoles
      .filter((role) => role.id !== guildId && !role.managed)
      .sort(byRank)
      .map((role) => ({
        ...{ id: role.id, name: role.name, color: colorOf(role) },
        problem: problemOf(role, highest),
      })),
    hackosRoles,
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
