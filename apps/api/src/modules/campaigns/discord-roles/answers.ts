import type { Language } from "@hackos/shared/locale";
import { config } from "../../../config.js";
import { pool } from "../../../db/pool.js";
import { translateEmail } from "../../../lib/i18n.js";
import { getQueue, registerWorker } from "../../../lib/queues.js";
import { valkey } from "../../../lib/valkey.js";
import { ONLY_FOR_WHO_ASKED } from "../discord-commands/messages.js";
import { queueAnswer } from "../discord-commands/queue.js";
import { createDiscordApi } from "../social/discord-api.js";
import { discordBot } from "../social/index.js";
import { SocialProviderError } from "../social/provider.js";
import { readHeldRoles, readLinkedUser, settleAccount } from "./given.js";

const QUEUE = "discord-answers";
/** Discord accepts changes to an answer for this long. */
const ANSWER_SECONDS = 15 * 60;

/** Somebody who used a command and still waits for its answer. */
export interface Asked {
  applicationId: string;
  /** Lets hackOS write in that answer, and in nothing else. */
  token: string;
  channelId: string | null;
  language: Language;
  /** Missing in the ones of the previous release, which only had `/role`. */
  command?: "role" | "queue";
  /** The roles that they had then. */
  had: string[];
}

const keyOf = (discordUserId: string) => `discord-roles:asked:${discordUserId}`;

export async function readAsked(discordUserId: string): Promise<Asked | null> {
  const found = await valkey.get(keyOf(discordUserId));
  return found ? (JSON.parse(found) as Asked) : null;
}

const confirmedRoles = async (discordUserId: string) =>
  (await readHeldRoles(pool, discordUserId)).filter((row) => row.isWanted && row.isConfirmed);

export async function rememberAsked(
  discordUserId: string,
  asked: Omit<Asked, "had">,
): Promise<void> {
  const had = (await confirmedRoles(discordUserId)).map(({ roleId }) => roleId);
  const value = JSON.stringify({ ...asked, had } satisfies Asked);
  await valkey.set(keyOf(discordUserId), value, "EX", ANSWER_SECONDS);
}

/** Discord waits 3 s for an answer and giving a role can take longer, so the worker does it. */
export async function answerAgain(discordUserId: string): Promise<void> {
  if (!(await readAsked(discordUserId))) return;
  await getQueue(QUEUE).add(
    "answer",
    { discordUserId },
    {
      ...{ attempts: 3, backoff: { type: "exponential", delay: 2_000 } },
      ...{ removeOnComplete: true, removeOnFail: true },
    },
  );
}

const mention = ({ roleId }: { roleId: string }) => `<@&${roleId}>`;

/** Names people and roles without notifying anybody. */
const message = (description: string, color: string | null) => ({
  content: "",
  embeds: [{ description, ...(color && { color: Number.parseInt(color.slice(1), 16) }) }],
  components: [],
  allowed_mentions: { parse: [] },
});

async function privateAnswer(discordUserId: string, language: Language) {
  const rows = (await readHeldRoles(pool, discordUserId)).filter(({ isWanted }) => isWanted);
  const given = rows.filter(({ isConfirmed }) => isConfirmed);
  const [shown, key] =
    given.length > 0
      ? [given, "roleGiven"]
      : rows.length > 0
        ? [rows, "rolePending"]
        : [[], "roleNothing"];
  const list = new Intl.ListFormat(language).format(shown.map(mention));
  const text = translateEmail(`discord.${key}`, language, { count: shown.length, roles: list });
  return message(text, shown.find(({ color }) => color)?.color ?? null);
}

/** Finishes the answer to a command, and tells the channel about a role that is new. */
export async function answerAsked(discordUserId: string): Promise<void> {
  const asked = await readAsked(discordUserId);
  if (!asked || !config.DISCORD_BOT_TOKEN) return;
  const { applicationId, token, language, had, command } = asked;
  await settleAccount(discordUserId);
  const userId = command === "queue" ? await readLinkedUser(discordUserId) : null;
  if (command === "queue" && !userId) return;
  const api = createDiscordApi(discordBot());
  const answers = `/webhooks/${applicationId}/${token}`;
  await api.change("finish answer", "PATCH", `${answers}/messages/@original`, {
    ...(userId
      ? await queueAnswer(userId, language)
      : await privateAnswer(discordUserId, language)),
    flags: ONLY_FOR_WHO_ASKED,
  });
  const fresh = (await confirmedRoles(discordUserId)).filter(({ roleId }) => !had.includes(roleId));
  // Only who takes the note away tells the channel, so it is never told twice.
  const isMine = (await valkey.del(keyOf(discordUserId))) === 1;
  if (!isMine || fresh.length === 0) return;
  const roles = new Intl.ListFormat(language).format(fresh.map(mention));
  const news = translateEmail("discord.roleNews", language, {
    ...{ count: fresh.length, roles, person: `<@${discordUserId}>` },
  });
  const color = fresh.find((one) => one.color)?.color ?? null;
  await api.change("tell the channel", "POST", answers, message(news, color)).catch((error) => {
    // `api` logs it. The person already has their role and their answer.
    if (!(error instanceof SocialProviderError)) throw error;
  });
}

registerWorker(QUEUE, ({ data }) => answerAsked(data.discordUserId));
