import { createDiscordApi, type DiscordSettings, discordAnswers } from "./discord-api.js";
import { readDiscordChannels } from "./discord-channels.js";
import {
  type CorrectInput,
  type FindPostResult,
  MEDIA_EXTENSIONS,
  type PublishedPost,
  type PublishInput,
  type SentPost,
  type SocialPost,
  type SocialProvider,
  SocialProviderError,
} from "./provider.js";

const DISCORD_EPOCH_MS = 1_420_070_400_000;
/** Between our clock and Discord's. */
const CLOCK_MARGIN_MS = 10_000;
const PAGE_SIZE = 100;

/** Discord's ids carry their time, so one can be made to ask for what came after a moment. */
const firstIdOf = (time: number) => (BigInt(time - DISCORD_EPOCH_MS) << 22n).toString();

/** Discord takes up to 25 characters, and the 36 of a UUID are 22 in base64. */
const nonceOf = (key: string) => Buffer.from(key.replaceAll("-", ""), "hex").toString("base64url");

/**
 * What can be compared with what Discord kept: it drops some invisible characters and piled up
 * accents, and leaves only the name of an emoji that the bot cannot use.
 */
const visible = (text: string) =>
  text.replace(/<a?(:\w+:)\d+>/g, "$1").replace(/[\p{C}\p{M}\p{Z}]+/gu, "");

function allowedMentions(mentions: PublishInput["mentions"] = []) {
  const idsOf = (wanted: "role" | "person") =>
    mentions.filter(({ kind }) => kind === wanted).map(({ id }) => id);
  const parse = mentions.some(({ kind }) => kind === "all") ? ["everyone"] : [];
  return { parse, roles: idsOf("role"), users: idsOf("person") };
}

/** The names are neutral: ours may say what is about to be announced. */
function requestBody({ key, text, thread, mentions, media }: PublishInput): FormData {
  const form = new FormData();
  const attachments: { id: number; filename: string; description?: string }[] = [];
  for (const [id, { type, altText, bytes }] of media.entries()) {
    if (!bytes) throw new Error("A file for Discord came without its bytes");
    const filename = `media-${id + 1}.${MEDIA_EXTENSIONS[type]}`;
    attachments.push({ id, filename, ...(altText && { description: altText }) });
    form.append(`files[${id}]`, new Blob([new Uint8Array(bytes)], { type }), filename);
  }
  const message = { content: text, attachments, allowed_mentions: allowedMentions(mentions) };
  // A forum ignores the nonce.
  const payload = thread
    ? { name: thread.title, applied_tags: thread.tagIds, message }
    : { ...message, nonce: nonceOf(key), enforce_nonce: true };
  form.append("payload_json", JSON.stringify(payload));
  return form;
}

/** A bot in one Discord server behind the contract of docs/features/campaigns/social-provider.md (#1420). */
export function createDiscordProvider(
  settings: DiscordSettings & { guildId: string },
): SocialProvider {
  const { guildId } = settings;
  const api = createDiscordApi(settings);

  const publishedPost = (providerPostId: string, url: string | null) =>
    ({ providerPostId, state: "published", url, failure: null }) satisfies SocialPost;

  const urlOf = (channelId: string, messageId: string) =>
    `https://discord.com/channels/${guildId}/${channelId}/${messageId}`;

  const threadUrlOf = (threadId: string) => `https://discord.com/channels/${guildId}/${threadId}`;

  async function connectedBot(channelId: string): Promise<string | null> {
    const { botId, channels } = await readDiscordChannels(api, guildId);
    const isConnected = channels.some(
      ({ id, status }) => id === channelId && status === "connected",
    );
    return isConnected ? botId : null;
  }

  async function send(input: PublishInput): Promise<PublishedPost> {
    const { channelId, thread } = input;
    if (!(await connectedBot(channelId))) throw new SocialProviderError("channel_disconnected");
    const path = `/channels/${channelId}/${thread ? "threads" : "messages"}`;
    const { id } = await api.create(path, requestBody(input));
    return publishedPost(id, thread ? threadUrlOf(id) : urlOf(channelId, id));
  }

  async function findById({ channelId, title }: SentPost, id: string): Promise<FindPostResult> {
    // The first message of a thread has the id of the thread, and is inside it.
    const path = `/channels/${title === undefined ? channelId : id}/messages/${id}`;
    try {
      await api.read("find post", discordAnswers.created, path);
      return { outcome: "found", post: publishedPost(id, null) };
    } catch (error) {
      // It was there, so not finding it now does not say that it was not published.
      if (error instanceof SocialProviderError && error.code === "channel_disconnected") {
        return { outcome: "inconclusive" };
      }
      throw error;
    }
  }

  /** Discord forgets the nonce of a message, so what tells ours apart is who wrote it and what. */
  async function findByContent({ channelId, text, files, at }: SentPost): Promise<FindPostResult> {
    const botId = await connectedBot(channelId);
    if (!botId) return { outcome: "inconclusive" };
    const after = firstIdOf(at.getTime() - CLOCK_MARGIN_MS);
    const messages = await api.read(
      "find post",
      discordAnswers.messages,
      `/channels/${channelId}/messages?after=${after}&limit=${PAGE_SIZE}`,
    );
    const [first, ...others] = messages.filter(
      ({ author, content, attachments }) =>
        author.id === botId && visible(content) === visible(text) && attachments.length === files,
    );
    if (first && others.length === 0) {
      return { outcome: "found", post: publishedPost(first.id, urlOf(channelId, first.id)) };
    }
    const isWhole = messages.length < PAGE_SIZE;
    return { outcome: !first && isWhole ? "not_found" : "inconclusive" };
  }

  /** The archived ones last: a thread closed between the two reads is then in one of them. */
  async function findThread({ channelId, title, at }: SentPost): Promise<FindPostResult> {
    const botId = await connectedBot(channelId);
    if (!botId) return { outcome: "inconclusive" };
    const list = (path: string) => api.read("find post", discordAnswers.threads, path);
    const { threads: open } = await list(`/guilds/${guildId}/threads/active`);
    const { threads: closed, has_more: hasMore } = await list(
      `/channels/${channelId}/threads/archived/public?limit=${PAGE_SIZE}`,
    );
    const after = BigInt(firstIdOf(at.getTime() - CLOCK_MARGIN_MS));
    const ours = [...open, ...closed].filter(
      (thread) =>
        thread.parent_id === channelId &&
        thread.owner_id === botId &&
        visible(thread.name) === visible(title ?? "") &&
        BigInt(thread.id) > after,
    );
    const [first, ...others] = new Set(ours.map(({ id }) => id));
    if (first && others.length === 0) {
      return { outcome: "found", post: publishedPost(first, threadUrlOf(first)) };
    }
    const oldest = closed.at(-1)?.thread_metadata.archive_timestamp;
    const isWhole = !hasMore || (oldest !== undefined && Date.parse(oldest) < at.getTime());
    return { outcome: !first && isWhole ? "not_found" : "inconclusive" };
  }

  /**
   * The title first: it opens a thread that was closed, where nothing can change. Discord only takes
   * two new titles every ten minutes, and refuses the third one before anything has changed.
   */
  async function correct(input: CorrectInput): Promise<"corrected" | "gone"> {
    const { providerPostId: id, channelId, text, title, mentions } = input;
    if (!(await connectedBot(channelId))) throw new SocialProviderError("channel_disconnected");
    const path = `/channels/${title === undefined ? channelId : id}/messages/${id}`;
    let hasNewTitle = false;
    try {
      if (title !== undefined) {
        await api.correct(`/channels/${id}`, { archived: false, name: title });
        hasNewTitle = true;
      }
      await api.correct(path, { content: text, allowed_mentions: allowedMentions(mentions) });
      return "corrected";
    } catch (error) {
      if (!(error instanceof SocialProviderError)) throw error;
      const { code, details } = error;
      if (code === "channel_disconnected") {
        const sent = { channelId, title, text, files: 0, at: new Date() };
        const found = await findById(sent, id).catch((failure) => {
          if (!hasNewTitle || !(failure instanceof SocialProviderError)) throw failure;
          throw new SocialProviderError("outcome_unknown");
        });
        if (found.outcome !== "found") return "gone";
      }
      if (hasNewTitle) throw new SocialProviderError("outcome_unknown");
      // A moderator locked the thread, for example.
      throw code === "channel_disconnected"
        ? new SocialProviderError("content_rejected", { reason: details.reason })
        : error;
    }
  }

  return {
    filesTravelWithPost: true,
    correct,

    listChannels: async () => (await readDiscordChannels(api, guildId)).channels,

    /** Discord has no upload apart: the files travel inside the message. */
    uploadMedia: async ({ type }) => ({ type, reference: "in_message" }),

    async publish(input) {
      try {
        return await send(input);
      } catch (error) {
        if (!input.inDoubt || !(error instanceof SocialProviderError)) throw error;
        const { retryAfterSeconds } = error.details;
        throw new SocialProviderError("outcome_unknown", { retryAfterSeconds });
      }
    },

    async findPost({ providerPostId, sent }) {
      if (!sent) return { outcome: "inconclusive" };
      if (providerPostId) return findById(sent, providerPostId);
      return sent.title === undefined ? findByContent(sent) : findThread(sent);
    },
  };
}
