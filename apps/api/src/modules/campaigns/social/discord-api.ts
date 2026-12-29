import { z } from "zod";
import { askProvider, NotSentError, type ProviderAnswer, type ProviderRequest } from "./http.js";
import { cleanReason, type SocialErrorCode, SocialProviderError } from "./provider.js";

export interface DiscordSettings {
  apiUrl: string;
  token: string;
  /** Discord asks every bot to say in its `User-Agent` where it comes from. */
  webUrl: string;
  callTimeoutMs?: number;
  publishTimeoutMs?: number;
}

const CALL_TIMEOUT_MS = 15_000;
/** 25 MB, the heaviest message, at about 3 Mbit/s. */
const PUBLISH_TIMEOUT_MS = 80_000;

const id = z.string();
const flags = z.number().default(0);
const tag = z.object({ id, name: z.string(), moderated: z.boolean() });
const thread = z.object({
  id,
  name: z.string(),
  parent_id: id.nullish(),
  owner_id: id.nullish(),
  thread_metadata: z.object({ archive_timestamp: z.string() }),
});
const person = z.object({
  user: z.object({
    ...{ id, username: z.string(), global_name: z.string().nullish() },
    bot: z.boolean().default(false),
  }),
  nick: z.string().nullish(),
});
const overwrite = z.object({ id, allow: z.string(), deny: z.string() });

export const discordAnswers = {
  me: z.object({ id, username: z.string() }),
  application: z.object({
    id,
    verify_key: z.string(),
    redirect_uris: z
      .array(z.string())
      .nullish()
      .transform((list) => list ?? []),
    interactions_endpoint_url: z.string().nullish(),
  }),
  servers: z.array(z.object({ id, name: z.string() })),
  channels: z.array(
    z.object({
      id,
      type: z.number(),
      name: z.string(),
      position: z.number(),
      parent_id: id.nullish(),
      permission_overwrites: z.array(overwrite).default([]),
      flags,
      available_tags: z.array(tag).default([]),
    }),
  ),
  roles: z.array(
    z.object({
      ...{ id, name: z.string(), permissions: z.string(), position: z.number() },
      mentionable: z.boolean(),
      color: z.number().default(0),
      /** Of a bot or of an integration. */
      managed: z.boolean(),
    }),
  ),
  member: z.object({ roles: z.array(id) }),
  person,
  people: z.array(person),
  created: z.object({ id }),
  gateway: z.object({
    url: z.string(),
    session_start_limit: z.object({ remaining: z.number(), reset_after: z.number() }),
  }),
  threads: z.object({ threads: z.array(thread), has_more: z.boolean().default(false) }),
  messages: z.array(
    z.object({
      id,
      content: z.string(),
      author: z.object({ id }),
      attachments: z.array(z.unknown()),
    }),
  ),
};

export type DiscordRole = z.infer<typeof discordAnswers.roles>[number];
export type DiscordChannel = z.infer<typeof discordAnswers.channels>[number];

interface FieldErrors {
  _errors?: { message?: unknown }[];
  [field: string]: unknown;
}

/** Discord's own message is only "Invalid Form Body": what is wrong is inside, field by field. */
function fieldReason(errors: unknown): string | null {
  if (typeof errors !== "object" || errors === null) return null;
  const { _errors: own, ...fields } = errors as FieldErrors;
  const message = own?.[0]?.message;
  if (typeof message === "string") return message;
  for (const field of Object.values(fields)) {
    const found = fieldReason(field);
    if (found) return found;
  }
  return null;
}

function reasonOf({ body }: ProviderAnswer): string | null {
  const { message, errors } = (body ?? {}) as { message?: unknown; errors?: unknown };
  const reason = fieldReason(errors) ?? message;
  return typeof reason === "string" ? cleanReason(reason) : null;
}

/** https://docs.discord.com/developers/topics/opcodes-and-status-codes#http */
const REFUSALS = new Map<number, SocialErrorCode>([
  [400, "content_rejected"],
  [403, "channel_disconnected"],
  [404, "channel_disconnected"],
  [413, "content_rejected"],
  [429, "rate_limited"],
]);

function refusal(answer: ProviderAnswer, otherwise: SocialErrorCode): SocialProviderError {
  if (answer.status === 401) {
    return new SocialProviderError("provider_not_configured", {
      configuration: { variable: "DISCORD_BOT_TOKEN", problem: "refused" },
    });
  }
  const { retryAfterSeconds } = answer;
  return new SocialProviderError(REFUSALS.get(answer.status) ?? otherwise, {
    retryAfterSeconds,
    reason: reasonOf(answer),
  });
}

export type DiscordApi = ReturnType<typeof createDiscordApi>;

/** Discord's REST API v10 with the bot's token (#1420). */
export function createDiscordApi(settings: DiscordSettings) {
  async function ask(
    operation: string,
    whenUnanswered: "outcome_unknown" | "provider_unavailable",
    request: Pick<ProviderRequest, "method" | "body" | "timeoutMs"> & { path: string },
  ): Promise<ProviderAnswer> {
    let answer: ProviderAnswer;
    try {
      answer = await askProvider({
        ...{ method: request.method, body: request.body, timeoutMs: request.timeoutMs },
        url: `${settings.apiUrl}${request.path}`,
        headers: {
          authorization: `Bot ${settings.token}`,
          accept: "application/json",
          "user-agent": `DiscordBot (${settings.webUrl}, 1)`,
          ...(typeof request.body === "string" && { "content-type": "application/json" }),
        },
        secret: settings.token,
      });
    } catch (error) {
      logFailure(operation, (error as Error).message);
      const code = error instanceof NotSentError ? "provider_unavailable" : whenUnanswered;
      throw new SocialProviderError(code);
    }
    if (answer.status >= 200 && answer.status < 300) return answer;
    if (answer.status === 404 && request.method === "DELETE") return answer;
    logFailure(operation, `HTTP ${answer.status}`);
    throw refusal(answer, whenUnanswered);
  }

  function understood<T>(
    operation: string,
    schema: z.ZodType<T>,
    { body }: ProviderAnswer,
    otherwise: SocialErrorCode,
  ): T {
    const parsed = schema.safeParse(body);
    if (parsed.success) return parsed.data;
    logFailure(operation, "unexpected answer");
    throw new SocialProviderError(otherwise);
  }

  const timeoutMs = settings.callTimeoutMs ?? CALL_TIMEOUT_MS;

  return {
    async read<T>(operation: string, schema: z.ZodType<T>, path: string): Promise<T> {
      const answer = await ask(operation, "provider_unavailable", {
        ...{ method: "GET", path, timeoutMs },
      });
      return understood(operation, schema, answer, "provider_unavailable");
    },

    async correct(path: string, body: object): Promise<void> {
      const correction = { method: "PATCH" as const, path, body: JSON.stringify(body), timeoutMs };
      await ask("correct post", "outcome_unknown", correction);
    },

    /** For what ends the same when it is asked twice, or does no harm. */
    async change(operation: string, method: "PUT" | "PATCH" | "POST", path: string, body = {}) {
      const change = { method, path, body: JSON.stringify(body), timeoutMs };
      await ask(operation, "provider_unavailable", change);
    },

    /** What is already gone counts as removed. */
    async remove(operation: string, path: string): Promise<void> {
      await ask(operation, "provider_unavailable", { method: "DELETE", path, timeoutMs });
    },

    async create(path: string, body: FormData): Promise<{ id: string }> {
      const answer = await ask("publish", "outcome_unknown", {
        ...{ method: "POST", path, body },
        timeoutMs: settings.publishTimeoutMs ?? PUBLISH_TIMEOUT_MS,
      });
      return understood("publish", discordAnswers.created, answer, "outcome_unknown");
    },
  };
}

function logFailure(operation: string, cause: string): void {
  console.error(`[discord] ${operation} failed: ${cause}`);
}
