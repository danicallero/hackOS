import { createPublicKey, type KeyObject, verify } from "node:crypto";
import type { Language } from "@hackos/shared/locale";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { pool } from "../../../db/pool.js";
import { routeAccessOption } from "../../../lib/route-policy.js";
import { UnauthorizedError } from "../../../runtime/errors.js";
import { normalizeLanguage } from "../../notifications/templates.js";
import { type Asked, answerAgain, rememberAsked } from "../discord-roles/answers.js";
import { readLinkedUser } from "../discord-roles/given.js";
import {
  DISCORD_PAGE,
  givesRoles,
  readApplication,
  readDiscordSettings,
} from "../discord-roles/settings.js";
import { socialUnavailable } from "../social/channels.js";
import { createDiscordApi } from "../social/discord-api.js";
import { discordBot } from "../social/index.js";
import { SocialProviderError } from "../social/provider.js";
import { challengeAnswer, challengeChoices } from "./challenges.js";
import { linkTo, ONLY_FOR_WHO_ASKED, said, textIn } from "./messages.js";
import { queueAnswer } from "./queue.js";
import { COMMANDS } from "./registered.js";
import { scheduleAnswer } from "./schedule.js";

const BODY_LIMIT = 64 * 1024;
const TOLERANCE_SECONDS = 300;

/** What goes before the 32 bytes of an Ed25519 key to make it one that Node reads (RFC 8410). */
const ED25519_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

let known: { token: string; key: KeyObject } | undefined;

/** Discord signs with the key of the bot's application, which never changes. */
async function publicKey(): Promise<KeyObject> {
  const bot = discordBot();
  if (known?.token === bot.token) return known.key;
  const { verify_key: hex } = await readApplication(createDiscordApi(bot));
  const der = Buffer.concat([ED25519_PREFIX, Buffer.from(hex, "hex")]);
  known = { token: bot.token, key: createPublicKey({ key: der, format: "der", type: "spki" }) };
  return known.key;
}

async function assertFromDiscord({ headers }: FastifyRequest, body: Buffer): Promise<void> {
  const signature = headers["x-signature-ed25519"];
  const timestamp = headers["x-signature-timestamp"];
  const isRecent = Math.abs(Date.now() / 1000 - Number(timestamp)) <= TOLERANCE_SECONDS;
  if (typeof signature !== "string" || typeof timestamp !== "string" || !isRecent) {
    throw new UnauthorizedError("Invalid Discord signature");
  }
  const key = await publicKey().catch((error) => {
    throw error instanceof SocialProviderError ? socialUnavailable(error) : error;
  });
  const signed = Buffer.concat([Buffer.from(timestamp), body]);
  if (!verify(null, signed, key, Buffer.from(signature, "hex"))) {
    throw new UnauthorizedError("Invalid Discord signature");
  }
}

/** https://docs.discord.com/developers/interactions/receiving-and-responding */
const PING = 1;
const USED_COMMAND = 2;
const WRITES_OPTION = 4;
const PONG = { type: 1 };

const interaction = z.object({
  type: z.number(),
  application_id: z.string().optional(),
  token: z.string().optional(),
  guild_id: z.string().optional(),
  channel_id: z.string().optional(),
  member: z.object({ user: z.object({ id: z.string() }) }).optional(),
  locale: z.string().default("en"),
  data: z
    .object({
      name: z.string().optional(),
      options: z.array(z.object({ value: z.unknown() })).default([]),
    })
    .optional(),
});
type Interaction = z.infer<typeof interaction>;

/** Discord says that the bot is thinking until the worker finishes the answer. */
const FINISHED_LATER = { type: 5, data: { flags: ONLY_FOR_WHO_ASKED } };

const toEverybody = (data: object) => ({ type: 4, data });
const toWhoAsked = (data: object) => toEverybody({ ...data, flags: ONLY_FOR_WHO_ASKED });

/** hackOS remembers who gets the link, and finishes this answer when they link their account. */
async function askToLink(received: Interaction, command: Asked["command"], language: Language) {
  const say = textIn(language);
  await remember(received, command, language);
  return toWhoAsked(
    said(say(command === "queue" ? "queueLink" : "roleAnswer"), [
      linkTo(say("openHackos"), DISCORD_PAGE),
    ]),
  );
}

async function remember(
  { application_id: applicationId, token, channel_id: channelId, member }: Interaction,
  command: Asked["command"],
  language: Language,
): Promise<boolean> {
  if (!member || !applicationId || !token) return false;
  await rememberAsked(member.user.id, {
    ...{ applicationId, token, language, command },
    channelId: channelId ?? null,
  });
  return true;
}

async function roleOrQueue(
  received: Interaction,
  command: Asked["command"],
  language: Language,
): Promise<object> {
  const discordUserId = received.member?.user.id;
  const userId = discordUserId ? await readLinkedUser(discordUserId) : null;
  if (!discordUserId || !userId) return askToLink(received, command, language);
  if (command === "queue") return toWhoAsked(await queueAnswer(userId, language));
  if (!(await remember(received, command, language))) return askToLink(received, command, language);
  await answerAgain(discordUserId);
  return FINISHED_LATER;
}

async function answerTo(received: Interaction): Promise<object> {
  if (received.type === PING) return PONG;
  const language = normalizeLanguage(received.locale.slice(0, 2));
  const say = textIn(language);
  const { guildId, roles } = await readDiscordSettings(pool);
  const isHere = guildId !== null && guildId === received.guild_id;
  const { name, options = [] } = received.data ?? {};
  const written = String(options[0]?.value ?? "");
  if (received.type === WRITES_OPTION) {
    return { type: 8, data: { choices: isHere ? await challengeChoices(written, language) : [] } };
  }
  if (!isHere || received.type !== USED_COMMAND) return toWhoAsked(said(say("notHere")));
  switch (name) {
    case COMMANDS.schedule:
      return toEverybody(await scheduleAnswer(language));
    case COMMANDS.challenge: {
      const found = await challengeAnswer(written, language);
      return found ? toEverybody(found) : toWhoAsked(said(say("challengeUnknown")));
    }
    case COMMANDS.role:
    case COMMANDS.queue:
      return givesRoles(roles)
        ? roleOrQueue(received, name, language)
        : toWhoAsked(said(say(name === COMMANDS.role ? "rolesClosed" : "notHere")));
    default:
      return toWhoAsked(said(say("notHere")));
  }
}

/** This scope keeps the raw body for the signature. */
export async function registerDiscordInteractions(app: FastifyInstance): Promise<void> {
  await app.register(async (scoped) => {
    scoped.addContentTypeParser("application/json", { parseAs: "buffer" }, (_req, body, done) =>
      done(null, body),
    );
    scoped.post(
      "/api/discord/interactions",
      {
        bodyLimit: BODY_LIMIT,
        ...routeAccessOption({ kind: "token", policy: "discord-interaction-signature" }),
        schema: {
          summary: "Discord interactions",
          description:
            "Discord says that somebody used a command of the bot, or is writing the challenge of one. The Ed25519 signature over the raw body is the only credential: 401 when it is not valid or is more than 5 minutes old, 413 over 64 KB, and 503 without `DISCORD_BOT_TOKEN` or when Discord does not give its key. The whole channel sees the answers to `/schedule` (H47) and `/challenge` (H45), with only what anybody can see without an account. Only that person sees the ones to `/role` (H43) and `/queue` (H38), which need a linked account. Without one the answer has a link to `/discord-role`, which is the same for everybody, so it proves nothing about who opens it, and the answer changes when they link their account in the next 15 minutes. The channel is told about a role that is new. The token of the answer is kept for those 15 minutes (#1420).",
        },
      },
      async (req) => {
        const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        await assertFromDiscord(req, body);
        return answerTo(interaction.parse(JSON.parse(body.toString())));
      },
    );
  });
}
