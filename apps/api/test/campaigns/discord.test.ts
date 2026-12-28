import "./env.js";
import { randomUUID } from "node:crypto";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import { config } from "../../src/config.js";
import { pool } from "../../src/db/pool.js";
import { createDiscordProvider } from "../../src/modules/campaigns/social/discord.js";
import {
  type PublishInput,
  type SocialProvider,
  SocialProviderError,
} from "../../src/modules/campaigns/social/provider.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { chooseGuild, useFakeDiscord } from "./discord-fixtures.js";
import { FAKE_BOT, FAKE_GUILD, FAKE_TOKEN, PERMISSIONS } from "./fake-discord.js";

const getApp = useTestApp();
const fake = useFakeDiscord();
const deny = (id: string, permissions: bigint) => ({ id, allow: "0", deny: String(permissions) });

describe("Discord channels (#1420)", () => {
  let reader: Record<string, string>;
  const read = async () =>
    (await getApp()).inject({ method: "GET", url: "/api/campaigns/channels", headers: reader });
  const listed = async () =>
    (await read())
      .json()
      .items.map(({ name, status }: { name: string; status: string }) => [name, status]);

  beforeEach(async () => {
    reader = asUser(await createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_READ]));
  });

  it("lists where the bot can write, as Discord orders them, without the ones it cannot see", async () => {
    const team = fake.addChannel({ type: 4, name: "Team", position: 1 });
    const info = fake.addChannel({ type: 4, name: "Info", position: 0 });
    fake.addChannel({ name: "general", position: 0, parent_id: team.id });
    fake.addChannel({ name: "general", position: 1, parent_id: info.id });
    fake.addChannel({
      ...{ name: "announcements", type: 5, position: 0, parent_id: info.id },
      permission_overwrites: [deny(FAKE_GUILD.id, PERMISSIONS.send)],
    });
    fake.addChannel({ name: "rules", position: 7 });
    fake.addChannel({
      ...{ name: "secret", position: 8 },
      permission_overwrites: [deny(FAKE_GUILD.id, PERMISSIONS.view)],
    });
    fake.addChannel({ name: "voice", type: 2, position: 9 });
    expect(await listed()).toEqual([
      ["#rules", "connected"],
      ["#announcements", "needs_reconnection"],
      ["#general (Info)", "connected"],
      ["#general (Team)", "connected"],
    ]);
  });

  it("lets the bot's own exception win over everyone's", async () => {
    fake.addChannel({
      name: "announcements",
      permission_overwrites: [
        { id: FAKE_BOT.id, allow: String(PERMISSIONS.send), deny: "0" },
        deny(FAKE_GUILD.id, PERMISSIONS.send),
      ],
    });
    expect(await listed()).toEqual([["#announcements", "connected"]]);
  });

  it("needs to read the history, because a search without it finds nothing", async () => {
    fake.addChannel({ name: "news" });
    fake.botPermissions &= ~PERMISSIONS.history;
    expect(await listed()).toEqual([["#news", "needs_reconnection"]]);
  });

  it("is off until the edition chooses its server, and empty once the bot has left it", async () => {
    fake.addChannel();
    await chooseGuild(null);
    const off = await read();
    expect(off.statusCode).toBe(503);
    expect(off.json().error.details).toEqual({ code: "discord_server_not_chosen" });
    expect(fake.received).toHaveLength(0);

    await chooseGuild(FAKE_GUILD.id);
    fake.guilds = [];
    expect((await read()).json()).toEqual({ items: [], unavailable: [] });
  });

  it("names the token that Discord refuses, never its value", async () => {
    config.DISCORD_BOT_TOKEN = "revoked.token";
    const res = await read();
    expect(res.json().error.details).toEqual({
      ...{ code: "social_provider_refused", variable: "DISCORD_BOT_TOKEN" },
    });
    expect(res.body).not.toContain("revoked.token");
  });
});

describe("Discord forums in the list of channels (#1420)", () => {
  const forums = async () => {
    const headers = asUser(await createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_READ]));
    const res = await (await getApp()).inject({ url: "/api/campaigns/channels", headers });
    return res.json().items.map(({ forum }: { forum: unknown }) => forum);
  };
  const talk = { id: "501", name: "Talk", moderated: false };
  const official = { id: "502", name: "Official", moderated: true };

  it("come with the tags the bot can use, and say when one is required", async () => {
    fake.addChannel({ type: 15, flags: 1 << 4, available_tags: [talk, official] });
    fake.addChannel({ type: 15 });
    fake.addChannel();
    expect(await forums()).toEqual([
      { tags: [{ id: "501", name: "Talk" }], needsTag: true },
      { tags: [], needsTag: false },
      undefined,
    ]);
  });

  it("offer the moderated tags to a bot that manages threads", async () => {
    fake.botPermissions |= PERMISSIONS.manageThreads;
    fake.addChannel({ type: 15, available_tags: [official] });
    expect(await forums()).toEqual([{ tags: [{ id: "502", name: "Official" }], needsTag: false }]);
  });
});

describe("who can be notified in Discord (#1420)", () => {
  const search = async (user: number, q: string) =>
    (await getApp()).inject({ url: `/api/campaigns/discord/people?q=${q}`, headers: asUser(user) });
  const writer = () => createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_WRITE]);

  it("offers the roles the bot can notify in each channel, and says if it can notify everyone", async () => {
    fake.addChannel({ name: "news" });
    const denied = PERMISSIONS.mentionEveryone.toString();
    fake.addChannel({
      ...{ name: "quiet" },
      permission_overwrites: [{ id: FAKE_GUILD.id, allow: "0", deny: denied }],
    });
    fake.addRole("701", "Hacker", { mentionable: true, position: 3 });
    fake.addRole("702", "Mentor", { position: 5 });
    fake.addRole("703", "Another bot", { mentionable: true, managed: true });
    fake.botPermissions |= PERMISSIONS.mentionEveryone;
    const user = await createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_READ]);
    const res = await (await getApp()).inject({
      ...{ url: "/api/campaigns/channels", headers: asUser(user) },
    });
    const [news, quiet] = res.json().items;
    expect(news.roles).toMatchObject([{ name: "Mentor" }, { name: "Hacker" }, { name: "Admin" }]);
    expect(quiet.roles).toEqual([{ id: "701", name: "Hacker" }]);
    expect([news.canNotifyAll, quiet.canNotifyAll]).toEqual([true, false]);
  });

  it("finds people by username or by their name in the server, without the bots", async () => {
    fake.addPerson("801", "ana.m", { nick: "Ana" });
    fake.addPerson("802", "xoel", { nick: "Anxo" });
    fake.addPerson("803", "an-helper", {
      user: { id: "803", username: "an-helper", global_name: null, bot: true },
    });
    const res = await search(await writer(), "an");
    expect(res.json().items).toEqual([
      { id: "801", name: "Ana", username: "ana.m" },
      { id: "802", name: "Anxo", username: "xoel" },
    ]);
  });

  it("needs to write campaigns, a server and an answer of Discord", async () => {
    const reader = await createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_READ]);
    expect((await search(reader, "an")).statusCode).toBe(403);
    const user = await writer();
    expect((await search(user, "")).statusCode).toBe(400);
    fake.failNext("GET /guilds", { status: 500 });
    const failed = await search(user, "an");
    expect(failed.statusCode).toBe(503);
    expect(failed.json().error.details.code).toBe("social_provider_unavailable");
    await chooseGuild(null);
    expect((await search(user, "an")).json().error.details.code).toBe("discord_server_not_chosen");
  });

  it("finds nobody for a review account (H54)", async () => {
    fake.addPerson("801", "ana.m");
    const user = await writer();
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [user]);
    expect((await search(user, "an")).json()).toEqual({ items: [] });
  });
});

describe("publishing in Discord (#1420)", () => {
  let provider: SocialProvider;
  let channelId: string;

  const attempt = (changes: Partial<PublishInput> = {}): PublishInput => ({
    ...{ key: randomUUID(), channelId, placement: "feed", text: "Doors open @everyone" },
    ...{ media: [], inDoubt: false },
    ...changes,
  });
  const poster = {
    type: "image/png",
    ...{ reference: "in_message", altText: "Poster" },
    bytes: Buffer.from("poster"),
  } as const;
  const errorOf = (input: PublishInput) =>
    provider.publish(input).then(
      () => expect.unreachable(),
      (error: SocialProviderError) => {
        expect(error).toBeInstanceOf(SocialProviderError);
        return error;
      },
    );
  const sentOf = ({ text, media }: PublishInput, at = new Date()) => ({
    ...{ channelId, text, files: media.length, at },
  });

  beforeEach(() => {
    channelId = fake.addChannel({ name: "news" }).id;
    provider = createDiscordProvider({
      ...{ apiUrl: fake.url, token: FAKE_TOKEN, webUrl: "https://os.example.com" },
      ...{ guildId: FAKE_GUILD.id, callTimeoutMs: 2_000, publishTimeoutMs: 2_000 },
    });
  });

  it("sends the text and its files in one message, which notifies nobody", async () => {
    const post = await provider.publish(attempt({ media: [poster] }));
    const [message] = fake.messages;
    expect(post).toEqual({
      ...{ providerPostId: message?.id, state: "published", failure: null },
      url: `https://discord.com/channels/${FAKE_GUILD.id}/${channelId}/${message?.id}`,
    });
    expect(message).toMatchObject({
      ...{ content: "Doors open @everyone", allowedMentions: { parse: [], roles: [], users: [] } },
      attachments: [
        { filename: "media-1.png", description: "Poster", bytes: 6, type: "image/png" },
      ],
    });
    expect(message?.nonce).toMatch(/^[\w-]{22}$/);
    expect(fake.received.at(-1)?.headers["user-agent"]).toBe(
      "DiscordBot (https://os.example.com, 1)",
    );
  });

  it("is the same message when the same attempt is repeated", async () => {
    const input = attempt();
    const first = await provider.publish(input);
    expect(await provider.publish({ ...input, inDoubt: true })).toEqual(first);
    expect(fake.messages).toHaveLength(1);
  });

  it.each([
    [400, "content_rejected"],
    [403, "channel_disconnected"],
    [404, "channel_disconnected"],
    [413, "content_rejected"],
    [429, "rate_limited"],
    [401, "provider_not_configured"],
    [500, "outcome_unknown"],
    [302, "outcome_unknown"],
  ])("reads a %s as %s, and as a doubt when it repeats a call", async (status, code) => {
    const fault = { status, headers: { "retry-after": "7" } };
    fake.failNext("POST /channels", fault);
    expect((await errorOf(attempt())).code).toBe(code);
    fake.failNext("POST /channels", fault);
    expect((await errorOf(attempt({ inDoubt: true }))).code).toBe("outcome_unknown");
  });

  it("says which part Discord refuses", async () => {
    const errors = { content: { _errors: [{ code: "X", message: "Must be 2000 or fewer." }] } };
    const body = { message: "Invalid Form Body", code: 50035, errors };
    fake.failNext("POST /channels", { status: 400, body });
    expect((await errorOf(attempt())).details.reason).toBe("Must be 2000 or fewer.");
  });

  it("calls nobody when the bot may not write there any more", async () => {
    fake.botPermissions &= ~PERMISSIONS.send;
    expect((await errorOf(attempt())).code).toBe("channel_disconnected");
    expect(fake.received.some(({ route }) => route.startsWith("POST"))).toBe(false);
  });

  it("finds by its content a message whose answer was lost", async () => {
    const input = attempt({ media: [poster] });
    fake.say(channelId, input.text);
    fake.say(channelId, input.text, "900000000000000009");
    fake.failNext("POST /channels", "publish_then_cut");
    expect((await errorOf(input)).code).toBe("outcome_unknown");
    const found = await provider.findPost({ key: input.key, sent: sentOf(input) });
    expect(found).toMatchObject({
      outcome: "found",
      post: { providerPostId: fake.messages.at(-1)?.id, state: "published" },
    });
  });

  it.each([
    ["an invisible character", "Doors\u202e open", "Doors open"],
    ["the accents over the fifth", `Z${"\u0335".repeat(9)}`, `Z${"\u0335".repeat(5)}`],
    ["all but the name of an emoji", "Doors <a:open:123456789012345678>", "Doors :open:"],
  ])("finds one from which Discord dropped %s, instead of sending it twice", async (_what, text, kept) => {
    const at = new Date();
    const { id } = fake.say(channelId, kept);
    const sent = { channelId, text, files: 0, at };
    expect(await provider.findPost({ key: randomUUID(), sent })).toMatchObject({
      ...{ outcome: "found", post: { providerPostId: id } },
    });
    fake.messages = [];
    fake.say(channelId, "Doors closed");
    expect(await provider.findPost({ key: randomUUID(), sent })).toEqual({ outcome: "not_found" });
  });

  it("says that it is not there only when it can be sure", async () => {
    const input = attempt();
    const find = (at?: Date) => provider.findPost({ key: input.key, sent: sentOf(input, at) });
    fake.say(channelId, "Something else");
    expect(await find()).toEqual({ outcome: "not_found" });

    fake.say(channelId, input.text);
    expect(await find(new Date(Date.now() + 60_000))).toEqual({ outcome: "not_found" });
    fake.say(channelId, input.text);
    expect(await find()).toEqual({ outcome: "inconclusive" });

    fake.messages = [];
    for (let count = 0; count < 100; count++) fake.say(channelId, "Chat", "900000000000000009");
    expect(await find()).toEqual({ outcome: "inconclusive" });
    fake.messages = [];
    fake.botPermissions &= ~PERMISSIONS.history;
    expect(await find()).toEqual({ outcome: "inconclusive" });
  });

  describe("in a forum", () => {
    const title = "Workshop: first steps";
    let forumId: string;
    const inForum = (changes: Partial<PublishInput> = {}) =>
      attempt({ channelId: forumId, thread: { title, tagIds: ["501"] }, ...changes });
    const find = (at = new Date()) =>
      provider.findPost({
        key: randomUUID(),
        sent: { channelId: forumId, text: "Doors open", title, files: 0, at },
      });

    beforeEach(() => {
      forumId = fake.addChannel({ type: 15, name: "talks" }).id;
    });

    it("opens a thread with its title, its tags and its files, which notifies nobody", async () => {
      const post = await provider.publish(inForum({ media: [poster] }));
      const [thread] = fake.threads;
      expect(thread).toMatchObject({
        ...{ name: title, applied_tags: ["501"], parent_id: forumId },
      });
      expect(post).toMatchObject({
        ...{ providerPostId: thread?.id, state: "published" },
        url: `https://discord.com/channels/${FAKE_GUILD.id}/${thread?.id}`,
      });
      expect(fake.messages).toMatchObject([
        {
          allowedMentions: { parse: [], roles: [], users: [] },
          attachments: [{ filename: "media-1.png" }],
        },
      ]);
    });

    it.each([
      ["open", null],
      ["closed", Date.now()],
    ])("finds by its title one that is %s", async (_state, archivedAt) => {
      fake.openThread(forumId, title, { owner_id: "900000000000000009" });
      fake.openThread(channelId, title);
      fake.openThread(forumId, "Another");
      expect(await find()).toEqual({ outcome: "not_found" });
      const { id } = fake.openThread(forumId, title, { archivedAt });
      expect(await find()).toMatchObject({ outcome: "found", post: { providerPostId: id } });
      expect(await find(new Date(Date.now() + 60_000))).toEqual({ outcome: "not_found" });
    });

    it("finds one whose title Discord cleaned, instead of opening it twice", async () => {
      const at = new Date();
      const { id } = fake.openThread(forumId, "First steps");
      const sent = { channelId: forumId, text: "", title: "First\u200b steps", files: 0, at };
      expect(await provider.findPost({ key: randomUUID(), sent })).toMatchObject({
        ...{ outcome: "found", post: { providerPostId: id } },
      });
    });

    it("stays in doubt with two alike, or with more closed ones than it can read", async () => {
      const at = new Date();
      for (let count = 0; count < 101; count++) {
        fake.openThread(forumId, "Old", { archivedAt: at.getTime() - 60_000 });
      }
      expect(await find(at)).toEqual({ outcome: "not_found" });
      for (const thread of fake.threads) thread.archivedAt = at.getTime() + 1_000;
      expect(await find(at)).toEqual({ outcome: "inconclusive" });
      fake.threads = [];
      fake.openThread(forumId, title);
      fake.openThread(forumId, title);
      expect(await find(at)).toEqual({ outcome: "inconclusive" });
    });

    it("looks at one it knows inside its own thread", async () => {
      const { providerPostId } = await provider.publish(inForum());
      const sent = { channelId: forumId, text: "", title, files: 0, at: new Date() };
      const look = () => provider.findPost({ key: randomUUID(), providerPostId, sent });
      expect(await look()).toMatchObject({ outcome: "found" });
      fake.messages = [];
      expect(await look()).toEqual({ outcome: "inconclusive" });
    });
  });

  it("does not take a deleted message for one that was never published", async () => {
    const input = attempt();
    const { providerPostId } = await provider.publish(input);
    const find = () => provider.findPost({ key: input.key, providerPostId, sent: sentOf(input) });
    expect(await find()).toMatchObject({ outcome: "found", post: { url: null } });
    fake.messages = [];
    expect(await find()).toEqual({ outcome: "inconclusive" });
  });
});

describe("the Discord server of an edition (#1420)", () => {
  let organizer: number;
  const roles = { sponsorRoleId: null, organizerRoleId: null, organizerFrom: [] };
  const choose = (serverId: string | null, user?: number) => call("PUT", { serverId, roles }, user);
  const call = async (method: "GET" | "PUT", payload?: object, user = organizer) =>
    (await getApp()).inject({
      ...{ method, url: "/api/campaigns/discord", headers: asUser(user) },
      ...(payload && { payload }),
    });
  const audits = async () =>
    (
      await pool.query(
        "SELECT actor_id, before, after FROM audit_log WHERE entity_type = 'discord_settings' ORDER BY id",
      )
    ).rows;

  beforeEach(async () => {
    organizer = await createUserWithCapabilities([CAPABILITIES.EVENT_MANAGE]);
    await chooseGuild(null);
  });

  it("offers the servers the bot is in and a link to invite it, never the token", async () => {
    const res = await call("GET");
    const { serverId, bot } = res.json();
    expect(serverId).toBeNull();
    expect(bot).toMatchObject({ name: FAKE_BOT.username, servers: [FAKE_GUILD] });
    const invite = new URL(bot.inviteUrl);
    expect(Object.fromEntries(invite.searchParams)).toEqual({
      ...{ client_id: FAKE_BOT.id, scope: "bot", permissions: "248832" },
    });
    expect(res.body).not.toContain(FAKE_TOKEN);
  });

  it("saves the choice once, with who made it (H53)", async () => {
    const res = await choose(FAKE_GUILD.id);
    expect(res.json().serverId).toBe(FAKE_GUILD.id);
    await choose(FAKE_GUILD.id);
    expect((await call("GET")).json().serverId).toBe(FAKE_GUILD.id);
    expect(await audits()).toHaveLength(1);
    const noRoles = {
      ...{ discordSponsorRole: null, discordOrganizerRole: null, discordOrganizerFrom: null },
    };
    expect((await audits())[0]).toEqual({
      actor_id: organizer,
      before: { discordServer: null, ...noRoles },
      after: { discordServer: FAKE_GUILD.name, ...noRoles },
    });
    expect((await choose(null)).json().serverId).toBeNull();
    expect(await audits()).toHaveLength(2);
  });

  it("refuses a server the bot is not in, and saves nothing", async () => {
    const res = await choose("100000000000000099");
    expect(res.statusCode).toBe(400);
    expect(res.json().error.details.code).toBe("discord_server_unknown");
    expect(await audits()).toHaveLength(0);
  });

  it("belongs to its edition", async () => {
    await choose(FAKE_GUILD.id);
    await pool.query(
      `UPDATE editions SET is_current = false;
       INSERT INTO editions (event_key, name, status, is_current) VALUES ('next', 'Next', 'active', true)`,
    );
    const theirs = await createUserWithCapabilities([CAPABILITIES.EVENT_MANAGE]);
    expect((await call("GET", undefined, theirs)).json().serverId).toBeNull();
  });

  it("works without a bot, and says when Discord fails", async () => {
    config.DISCORD_BOT_TOKEN = undefined;
    expect((await call("GET")).json()).toEqual({
      ...{ serverId: null, bot: null, roleOptions: null },
      roles: { sponsorRoleId: null, organizerRoleId: null, organizerFrom: [] },
    });
    config.DISCORD_BOT_TOKEN = "revoked.token";
    const res = await call("GET");
    expect(res.statusCode).toBe(503);
    expect(res.json().error.details.variable).toBe("DISCORD_BOT_TOKEN");
  });

  it("needs the capability to manage the event", async () => {
    const other = await createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_WRITE]);
    expect((await call("GET", undefined, other)).statusCode).toBe(403);
    expect((await choose(null, other)).statusCode).toBe(403);
  });
});
