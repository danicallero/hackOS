import "./env.js";
import type { CampaignPublication } from "@hackos/shared/campaigns";
import { beforeEach, describe, expect, it } from "vitest";
import { invalidateSharedCache } from "../../src/lib/shared-cache.js";
import { useTestApp } from "../helpers.js";
import { chooseGuild, useFakeDiscord } from "./discord-fixtures.js";
import { letTimePass, publicationWorld, work } from "./publication-fixtures.js";

const getApp = useTestApp();
const { call, publish, approve, createSender, withDraft } = publicationWorld(getApp);
const fake = useFakeDiscord();

beforeEach(() => {
  fake.addChannel({ name: "news" });
});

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

  it("asks for the server before scheduling anything", async () => {
    const { path, revision, senderHeaders } = await approved();
    await chooseGuild(null);
    const res = await publish(senderHeaders, path, undefined, revision);
    expect(res.statusCode).toBe(503);
    expect(res.json().error.details).toEqual({ code: "discord_server_not_chosen" });
  });
});
