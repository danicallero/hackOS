import "./env.js";
import { EventEmitter, once } from "node:events";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import type { CampaignPublication } from "@hackos/shared/campaigns";
import { beforeEach, describe, expect, it } from "vitest";
import { useTestApp } from "../helpers.js";
import { chooseGuild, useFakeDiscord } from "./discord-fixtures.js";
import { interceptStorage } from "./files.js";
import { letTimePass, makeDue, publicationWorld, work } from "./publication-fixtures.js";

const getApp = useTestApp();
const { call, publish, approve, createSender, withDraft } = publicationWorld(getApp);
const fake = useFakeDiscord();

beforeEach(() => {
  fake.addChannel({ name: "news" });
});

const sentToDiscord = () =>
  fake.received.filter(({ route }) => route.startsWith("POST /channels")).length;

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

  it("goes out once when storage is so slow that another worker takes the post", async () => {
    const { now } = await requested();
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
    expect(await now()).toMatchObject({ status: "published" });
    storage.emit("answered");
    await slow;
    expect(sentToDiscord()).toBe(1);
    expect(await now()).toMatchObject({ status: "published" });
  });

  it("asks for the server before scheduling anything", async () => {
    const { path, revision, senderHeaders } = await approved();
    await chooseGuild(null);
    const res = await publish(senderHeaders, path, undefined, revision);
    expect(res.statusCode).toBe(503);
    expect(res.json().error.details).toEqual({ code: "discord_server_not_chosen" });
  });
});
