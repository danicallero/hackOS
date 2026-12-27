import { createPublicKey, type KeyObject, verify } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { pool } from "../../../db/pool.js";
import { translateEmail } from "../../../lib/i18n.js";
import { routeAccessOption } from "../../../lib/route-policy.js";
import { UnauthorizedError } from "../../../runtime/errors.js";
import { normalizeLanguage } from "../../notifications/templates.js";
import { socialUnavailable } from "../social/channels.js";
import { createDiscordApi, discordAnswers } from "../social/discord-api.js";
import { discordBot } from "../social/index.js";
import { SocialProviderError } from "../social/provider.js";
import { signDiscordAccount, sponsorPageUrl } from "./link.js";
import { readDiscordSettings, SPONSOR_BUTTON } from "./settings.js";

const BODY_LIMIT = 64 * 1024;
const TOLERANCE_SECONDS = 300;

/** What goes before the 32 bytes of an Ed25519 key to make it one that Node reads (RFC 8410). */
const ED25519_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

let known: { token: string; key: KeyObject } | undefined;

/** Discord signs with the key of the bot's application, which never changes. */
async function publicKey(): Promise<KeyObject> {
  const bot = discordBot();
  if (known?.token === bot.token) return known.key;
  const { verify_key: hex } = await createDiscordApi(bot).read(
    "read application",
    discordAnswers.application,
    "/applications/@me",
  );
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
const COMPONENT = 3;
const PONG = { type: 1 };
const ONLY_FOR_WHO_PRESSED = 1 << 6;

const interaction = z.object({
  type: z.number(),
  guild_id: z.string().optional(),
  locale: z.string().default("en"),
  data: z.object({ custom_id: z.string().optional() }).optional(),
  member: z.object({ user: z.object({ id: z.string(), username: z.string() }) }).optional(),
});

const answer = (content: string, components: object[] = []) => ({
  type: 4,
  data: { flags: ONLY_FOR_WHO_PRESSED, content, components, allowed_mentions: { parse: [] } },
});

async function answerTo(received: z.infer<typeof interaction>): Promise<object> {
  if (received.type === PING) return PONG;
  const { guild_id: guildId, member, locale } = received;
  const language = normalizeLanguage(locale.slice(0, 2));
  const say = (key: string) => translateEmail(`discord.${key}`, language, {});
  const isTheButton = received.type === COMPONENT && received.data?.custom_id === SPONSOR_BUTTON;
  const settings = await readDiscordSettings(pool);
  if (!isTheButton || !member || !guildId || !settings.sponsors || settings.guildId !== guildId) {
    return answer(say("sponsorClosed"));
  }
  const { id, username: name } = member.user;
  const link = {
    ...{ type: 2, style: 5, label: say("sponsorOpen") },
    url: sponsorPageUrl(signDiscordAccount({ guildId, id, name })),
  };
  return answer(say("sponsorPrivateLink"), [{ type: 1, components: [link] }]);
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
            "Discord says that somebody pressed a button of the bot. The Ed25519 signature over the raw body is the only credential: 401 when it is not valid or is more than 5 minutes old, 413 over 64 KB, and 503 without `DISCORD_BOT_TOKEN` or when Discord does not give its key. The answer to the button of the sponsor role has a link that only that person sees, and stores nothing (H43, #1420).",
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
