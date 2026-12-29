import { createHmac, timingSafeEqual } from "node:crypto";
import type { DiscordReturn } from "@hackos/shared/discord-link";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { z } from "zod";
import { config } from "../../../config.js";
import { BadRequestError } from "../../../runtime/errors.js";
import { createDiscordApi, discordAnswers } from "../social/discord-api.js";
import { askProvider, NoAnswerError, NotSentError, type ProviderAnswer } from "../social/http.js";
import { discordBot } from "../social/index.js";
import { SocialProviderError } from "../social/provider.js";
import { discordPageUrl, readApplication } from "./settings.js";

/** https://docs.discord.com/developers/topics/oauth2#authorization-code-grant */
const AUTHORIZE_URL = "https://discord.com/oauth2/authorize";
const VALID_MS = 15 * 60 * 1000;
const TIMEOUT_MS = 15_000;

const stateSchema = z.object({ userId: z.number(), expiresAt: z.number() });
const tokenSchema = z.object({ access_token: z.string() });

export type DiscordIdentity = z.infer<typeof discordAnswers.me>;

const linkFailed = () =>
  new BadRequestError("Discord did not confirm the account", {
    code: ERROR_REASONS.DISCORD_LINK_FAILED,
  });

/** Its key is derived for this purpose alone, so no other token passes as one. */
function signature(payload: string): Buffer {
  const key = createHmac("sha256", config.BETTER_AUTH_SECRET)
    .update("hackos:discord-link-state:v1")
    .digest();
  return createHmac("sha256", key).update(payload).digest();
}

export function signState(userId: number, now = Date.now(), returnTo?: DiscordReturn): string {
  const state = JSON.stringify({ userId, expiresAt: now + VALID_MS, returnTo });
  const payload = Buffer.from(state).toString("base64url");
  return `${payload}.${signature(payload).toString("base64url")}`;
}

/** Nobody can make another person finish what they started: the state belongs to one account. */
function assertOwnState(userId: number, state: string): void {
  const [payload = "", mac = ""] = state.split(".", 2);
  const actual = Buffer.from(mac, "base64url");
  const expected = signature(payload);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw linkFailed();
  const read = stateSchema.parse(JSON.parse(Buffer.from(payload, "base64url").toString()));
  if (read.userId !== userId || read.expiresAt < Date.now()) throw linkFailed();
}

const secretProblem = (problem: "missing" | "refused") =>
  new SocialProviderError("provider_not_configured", {
    configuration: { variable: "DISCORD_CLIENT_SECRET", problem },
  });

async function readClient(): Promise<{ client_id: string; client_secret: string }> {
  const secret = config.DISCORD_CLIENT_SECRET;
  if (!secret) throw secretProblem("missing");
  const { id } = await readApplication(createDiscordApi(discordBot()));
  return { client_id: id, client_secret: secret };
}

export async function authorizeUrl(userId: number, returnTo?: DiscordReturn): Promise<string> {
  const { client_id } = await readClient();
  const query = new URLSearchParams({
    ...{ client_id, response_type: "code", scope: "identify" },
    ...{ redirect_uri: discordPageUrl(), state: signState(userId, Date.now(), returnTo) },
  });
  return `${AUTHORIZE_URL}?${query}`;
}

async function ask<T>(
  schema: z.ZodType<T>,
  path: string,
  secret: string,
  form?: URLSearchParams,
): Promise<T> {
  let answer: ProviderAnswer;
  try {
    answer = await askProvider({
      ...{ method: form ? "POST" : "GET", url: `${config.DISCORD_API_URL}${path}`, secret },
      headers: {
        accept: "application/json",
        ...(form
          ? { "content-type": "application/x-www-form-urlencoded" }
          : { authorization: `Bearer ${secret}` }),
      },
      ...{ body: form?.toString(), timeoutMs: TIMEOUT_MS },
    });
  } catch (error) {
    const isDown = error instanceof NotSentError || error instanceof NoAnswerError;
    throw isDown ? new SocialProviderError("provider_unavailable") : error;
  }
  const { status, body } = answer;
  const understood = schema.safeParse(body);
  if (status === 200 && understood.success) return understood.data;
  if (status === 200 || status === 429 || status >= 500)
    throw new SocialProviderError("provider_unavailable");
  const isOurs = (body as { error?: unknown } | undefined)?.error === "invalid_client";
  throw isOurs ? secretProblem("refused") : linkFailed();
}

/** Whose account it is, as Discord says after they signed in there. Its token is not kept. */
export async function identify(
  userId: number,
  { code, state }: { code: string; state: string },
): Promise<DiscordIdentity> {
  assertOwnState(userId, state);
  const client = await readClient();
  const form = new URLSearchParams({
    ...client,
    ...{ grant_type: "authorization_code", code, redirect_uri: discordPageUrl() },
  });
  const answer = await ask(tokenSchema, "/oauth2/token", client.client_secret, form);
  return ask(discordAnswers.me, "/users/@me", answer.access_token);
}
