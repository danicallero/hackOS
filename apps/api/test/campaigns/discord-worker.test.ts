import "./env.js";
import { EventEmitter, once } from "node:events";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import type { CampaignPublication } from "@hackos/shared/campaigns";
import type { PoolClient } from "pg";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { pool } from "../../src/db/pool.js";
import { invalidateSharedCache } from "../../src/lib/shared-cache.js";
import { useTestApp } from "../helpers.js";
import { chooseGuild, useFakeDiscord } from "./discord-fixtures.js";
import { FAKE_GUILD, PERMISSIONS } from "./fake-discord.js";
import { interceptStorage } from "./files.js";
import {
  killWorker,
  letTimePass,
  makeDue,
  publicationWorld,
  work,
} from "./publication-fixtures.js";

const getApp = useTestApp();
const { call, publish, approve, createSender, withDraft } = publicationWorld(getApp);
const fake = useFakeDiscord();

beforeEach(() => {
  fake.addChannel({ name: "news" });
});

const sentToDiscord = () =>
  fake.received.filter(({ route }) => route.startsWith("POST /channels")).length;

/** The tick finds nothing else due just before a post is due again, and hears it after that. */
function answerSearchLate(): void {
  const steps = new EventEmitter();
  const searched = once(steps, "searched");
  const givenBack = once(steps, "givenBack");
  const connect = pool.connect.bind(pool) as (...args: unknown[]) => Promise<PoolClient>;
  const connected = async (...args: unknown[]) => {
    const client = await connect(...args);
    // `pool.query` connects with a callback and gets no client here.
    if (!client) return client;
    let isGivingBack = false;
    const query = async (sql: string, values?: unknown[]) => {
      if (sql.includes("SET status = $3")) {
        isGivingBack = true;
        await searched;
      }
      const result = await client.query(sql, values);
      if (sql.includes("WITH due AS") && result.rows.length === 0) {
        steps.emit("searched");
        await givenBack;
        // What gave it back has to end first.
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      return result;
    };
    const release = (reason?: Error) => {
      client.release(reason);
      if (isGivingBack) steps.emit("givenBack");
    };
    return new Proxy(client, {
      get: (target, name) => ({ query, release })[name as string] ?? Reflect.get(target, name),
    });
  };
  const spy = vi.spyOn(pool, "connect").mockImplementation(connected as never);
  onTestFinished(() => spy.mockRestore());
}

/** The files take longer than the lease, so another worker publishes before the first one goes on. */
async function takenFromSlowStorage(): Promise<void> {
  const storage = new EventEmitter();
  const reading = once(storage, "reading");
  const answered = once(storage, "answered");
  let isFirst = true;
  interceptStorage(GetObjectCommand, async (send) => {
    if (isFirst) {
      isFirst = false;
      storage.emit("reading");
      await answered;
    }
    return send();
  });
  const slow = work();
  await reading;
  await makeDue();
  await work();
  storage.emit("answered");
  await slow;
}

/** An approved post with a file for the Discord channel. */
async function approved() {
  const { headers, approverHeaders, path, file } = await withDraft();
  const [channel] = fake.channels;
  const saved = await call(headers, "PATCH", path, {
    basedOn: 1,
    post: { channelId: channel?.id, placement: "feed", language: "en", text: "Doors open" },
  });
  expect(saved.json().post.channel).toEqual({
    ...{ id: channel?.id, network: "discord" },
    name: "#news",
  });
  const res = await approve(approverHeaders, path, 2);
  expect(res.statusCode, res.body).toBe(200);
  return { path, file, revision: res.json().revision, ...(await createSender()) };
}

async function requested() {
  const { path, file, revision, senderHeaders } = await approved();
  const res = await publish(senderHeaders, path, undefined, revision);
  expect(res.statusCode, res.body).toBe(202);
  const now = async (): Promise<CampaignPublication> =>
    (await call(senderHeaders, "GET", `${path}/publications`)).json().items[0];
  return { file, now };
}

describe("publishing a delivery in Discord (#1420)", () => {
  it("is published in one call, with its file and its address", async () => {
    const { file, now } = await requested();
    await work();
    const [message, ...others] = fake.messages;
    expect(others).toHaveLength(0);
    expect(message?.content).toBe("Doors open");
    expect(message?.attachments).toMatchObject([{ bytes: file.sizeBytes, type: file.mimeType }]);
    const done = await now();
    expect(done).toMatchObject({ status: "published", providerPostId: message?.id });
    expect(done.url).toContain(`/${message?.id}`);

    await letTimePass("2 minutes");
    await work();
    expect(await now()).toMatchObject({ status: "published", url: done.url });
  });

  it.each([
    ["was", "publish_then_cut"],
    ["was not", "cut"],
  ] as const)("ends with one message when nobody knew if it %s out", async (_was, fault) => {
    const { now } = await requested();
    fake.failNext("POST /channels", fault);
    await work();
    expect(await now()).toMatchObject({ status: "unknown", risk: "may_be_published" });
    await letTimePass("2 minutes");
    await work();
    expect(await now()).toMatchObject({ status: "published" });
    expect(fake.messages).toHaveLength(1);
  });

  describe("in a forum", () => {
    const talk = { id: "501", name: "Talk", moderated: false };
    const thread = { title: "First steps", tagIds: ["501"] };
    const words = { placement: "feed", language: "en", text: "Doors open" };

    async function inForum(written: { thread?: object } = { thread }) {
      const forum = fake.addChannel({ type: 15, name: "talks", available_tags: [talk] });
      const draft = await withDraft();
      const edit = (basedOn: number, changes: object) =>
        call(draft.headers, "PATCH", draft.path, {
          ...{ basedOn, items: [] },
          post: { channelId: forum.id, ...words, ...written, ...changes },
        });
      const res = await edit(1, {});
      const problems = async () => {
        await invalidateSharedCache("social-channels");
        const now = await call(draft.headers, "GET", draft.path);
        return now.json().problems.map(({ reason }: { reason: string }) => reason);
      };
      return { ...draft, forum, edit, res, problems };
    }

    it.each([
      "publish_then_cut",
      "cut",
    ] as const)("ends with one thread after a lost answer (%s)", async (fault) => {
      const { res, path, approverHeaders } = await inForum();
      expect(res.json().post.thread).toEqual({
        ...{ title: "First steps", tags: [{ id: "501", name: "Talk" }] },
      });
      const { revision } = (await approve(approverHeaders, path, 2)).json();
      const { senderHeaders } = await createSender();
      expect((await publish(senderHeaders, path, undefined, revision)).statusCode).toBe(202);
      fake.failNext("POST /channels", fault);
      await work();
      expect(fake.threads).toHaveLength(fault === "cut" ? 0 : 1);
      await letTimePass("2 minutes");
      await work();
      const [done] = (await call(senderHeaders, "GET", `${path}/publications`)).json().items;
      expect(done).toMatchObject({
        ...{ status: "published", content: { thread: { title: "First steps" } } },
      });
      expect(fake.threads).toMatchObject([{ name: "First steps", applied_tags: ["501"] }]);
    });

    it("opens one thread when storage is so slow that another worker takes the post", async () => {
      const { headers, file, path, approverHeaders } = await inForum();
      await call(headers, "PATCH", path, { basedOn: 2, items: [{ assetId: file.id }] });
      const { revision } = (await approve(approverHeaders, path, 3)).json();
      const { senderHeaders } = await createSender();
      await publish(senderHeaders, path, undefined, revision);
      await takenFromSlowStorage();
      expect(sentToDiscord()).toBe(1);
      expect(fake.threads).toHaveLength(1);
      const [done] = (await call(senderHeaders, "GET", `${path}/publications`)).json().items;
      expect(done).toMatchObject({ status: "published" });
    });

    it("needs a title, and a tag where the forum asks for one", async () => {
      const { res, forum, problems, edit, path, approverHeaders } = await inForum({});
      expect(res.json().post.thread).toEqual({ title: "", tags: [] });
      forum.flags = 1 << 4;
      expect(await problems()).toEqual(["tag_missing", "title_missing"]);
      expect((await approve(approverHeaders, path, 2)).statusCode).toBe(409);
      await edit(2, { thread });
      expect(await problems()).toEqual([]);
    });

    it("says when the forum no longer has a tag, and still lets the text change", async () => {
      const { forum, problems, edit } = await inForum();
      forum.available_tags = [];
      expect(await problems()).toEqual(["tag_unavailable"]);
      expect((await edit(2, { text: "Another" })).statusCode).toBe(200);
      expect((await edit(3, { thread: { ...thread, tagIds: [] } })).statusCode).toBe(200);
      expect(await problems()).toEqual([]);
    });

    it("refuses a tag of another forum, and a title out of a forum", async () => {
      const { edit } = await inForum();
      const refused = [
        await edit(2, { thread: { ...thread, tagIds: ["999"] } }),
        await edit(2, { channelId: fake.channels[0]?.id }),
      ];
      for (const res of refused) {
        expect(res.statusCode).toBe(400);
        expect(res.json().error.details.code).toBe("campaign_forum_tag_unknown");
      }
      const long = await edit(2, { thread: { ...thread, title: "a".repeat(101) } });
      expect(long.statusCode).toBe(400);
    });
  });

  it("is not in doubt when storage fails, because nothing was sent", async () => {
    const { now } = await requested();
    let isDown = true;
    interceptStorage(GetObjectCommand, (send) =>
      isDown ? Promise.reject(new Error("storage is down")) : send(),
    );
    await expect(work()).rejects.toThrow("unexpected errors in the worker");
    expect(await now()).toMatchObject({ status: "publishing" });
    expect(sentToDiscord()).toBe(0);
    isDown = false;
    await makeDue();
    await work();
    expect(await now()).toMatchObject({ status: "published" });
    expect(fake.messages).toHaveLength(1);
  });

  it("goes out in the tick that gives it back, also when nothing else was due (#2184)", async () => {
    const { now } = await requested();
    await killWorker("before");
    answerSearchLate();
    await work();
    expect(await now()).toMatchObject({ status: "published" });
    expect(fake.messages).toHaveLength(1);
  });

  it("goes out once when storage is so slow that another worker takes the post", async () => {
    const { now } = await requested();
    await takenFromSlowStorage();
    expect(sentToDiscord()).toBe(1);
    expect(await now()).toMatchObject({ status: "published" });
  });

  describe("notifying roles and people", () => {
    const hacker = { kind: "role", id: "701" };
    const ana = { kind: "person", id: "801" };
    const here = { kind: "all", id: "here" };

    async function written(mentions: object[]) {
      const draft = await withDraft();
      const edit = (basedOn: number, changes: object) =>
        call(draft.headers, "PATCH", draft.path, {
          ...{ basedOn, items: [] },
          post: {
            ...{ channelId: fake.channels[0]?.id, placement: "feed", language: "en" },
            ...{ text: "Doors open @everyone", mentions, ...changes },
          },
        });
      return { ...draft, edit, res: await edit(1, {}) };
    }

    beforeEach(() => {
      fake.addRole("701", "Hacker", { mentionable: true });
      fake.addRole("702", "Secret");
      fake.addPerson("801", "ana.m", { nick: "Ana" });
    });

    it.each([
      "publish_then_cut",
      "cut",
    ] as const)("names them once and notifies only them, also after a lost answer (%s)", async (fault) => {
      const { res, path, approverHeaders } = await written([hacker, ana]);
      expect(res.json().post.mentions).toEqual([
        { ...hacker, name: "Hacker" },
        { ...ana, name: "Ana" },
      ]);
      const { revision } = (await approve(approverHeaders, path, 2)).json();
      const { senderHeaders } = await createSender();
      await publish(senderHeaders, path, undefined, revision);
      fake.failNext("POST /channels", fault);
      await work();
      await letTimePass("2 minutes");
      await work();
      expect(fake.messages).toMatchObject([
        {
          content: "Doors open @everyone\n\n<@&701> <@801>",
          allowedMentions: { parse: [], roles: ["701"], users: ["801"] },
        },
      ]);
      const [done] = (await call(senderHeaders, "GET", `${path}/publications`)).json().items;
      expect(done).toMatchObject({
        status: "published",
        content: { text: "Doors open @everyone", mentions: [{ name: "Hacker" }, { name: "Ana" }] },
      });
    });

    it.each([
      ["everyone, whose role is the server itself", { kind: "role", id: FAKE_GUILD.id }],
      ["everyone, without the permission", { kind: "all", id: "everyone" }],
      ["a role that is not open to mentions", { kind: "role", id: "702" }],
      ["somebody who is not in the server", { kind: "person", id: "899" }],
    ])("refuses %s", async (_who, mention) => {
      const { res } = await written([mention]);
      expect(res.statusCode).toBe(400);
      expect(res.json().error.details.code).toBe("campaign_mention_unknown");
    });

    it.each([
      "channel",
      "forum",
    ] as const)("notifies everybody only as chosen, also after a lost answer (%s)", async (where) => {
      fake.botPermissions |= PERMISSIONS.mentionEveryone;
      if (where === "forum") fake.addChannel({ name: "ideas", type: 15 });
      const { edit, path, approverHeaders } = await written([]);
      const thread = where === "forum" && { thread: { title: "News", tagIds: [] } };
      const channelId = fake.channels.at(-1)?.id;
      const saved = await edit(2, { channelId, ...thread, mentions: [here] });
      expect(saved.json().post.mentions).toEqual([{ ...here, name: "here" }]);
      const { revision } = (await approve(approverHeaders, path, 3)).json();
      const { senderHeaders } = await createSender();
      await publish(senderHeaders, path, undefined, revision);
      fake.failNext("POST /channels", "publish_then_cut");
      await work();
      await letTimePass("2 minutes");
      await work();
      expect(fake.messages).toMatchObject([
        {
          content: "Doors open @\u200beveryone\n\n@here",
          allowedMentions: { parse: ["everyone"], roles: [], users: [] },
        },
      ]);
    });

    it("does not go out if the bot loses the permission to notify everybody after approving", async () => {
      fake.botPermissions |= PERMISSIONS.mentionEveryone;
      const { path, headers, approverHeaders } = await written([here]);
      const { revision } = (await approve(approverHeaders, path, 2)).json();
      const { senderHeaders } = await createSender();
      await publish(senderHeaders, path, undefined, revision);
      fake.botPermissions &= ~PERMISSIONS.mentionEveryone;
      await work();
      expect(fake.messages).toEqual([]);
      await invalidateSharedCache("social-channels");
      const now = (await call(headers, "GET", path)).json();
      expect(now.problems).toMatchObject([{ reason: "mention_unavailable" }]);
      expect(now.publication).toMatchObject({ status: "failed" });
    });

    it("takes each one once, and ten at most", async () => {
      expect((await written([ana, ana])).res.statusCode).toBe(400);
      const many = Array.from({ length: 11 }, (_, id) => ({ kind: "role", id: String(id) }));
      expect((await written(many)).res.statusCode).toBe(400);
    });

    it("stops when a role is gone, and still lets the text change", async () => {
      const { path, headers, approverHeaders, edit } = await written([hacker]);
      fake.roles = [];
      await invalidateSharedCache("social-channels");
      const now = await call(headers, "GET", path);
      expect(now.json().problems).toMatchObject([{ reason: "mention_unavailable" }]);
      expect((await approve(approverHeaders, path, 2)).statusCode).toBe(409);
      expect((await edit(2, { text: "Another" })).statusCode).toBe(200);
      expect((await edit(3, { mentions: [] })).json().problems).toEqual([]);
    });
  });

  it("asks for the server before scheduling anything", async () => {
    const { path, revision, senderHeaders } = await approved();
    await chooseGuild(null);
    const res = await publish(senderHeaders, path, undefined, revision);
    expect(res.statusCode).toBe(503);
    expect(res.json().error.details).toEqual({ code: "discord_server_not_chosen" });
  });
});
