import "./env.js";
import type { CampaignPublication } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { useFakeDiscord } from "./discord-fixtures.js";
import { PERMISSIONS } from "./fake-discord.js";
import { publicationWorld, work } from "./publication-fixtures.js";

const getApp = useTestApp();
const world = publicationWorld(getApp);
const { call, publish, approve, createSender, withDraft } = world;
const fake = useFakeDiscord();

const { CAMPAIGNS_READ, CAMPAIGNS_APPROVE, CAMPAIGNS_SEND } = CAPABILITIES;

beforeEach(() => {
  fake.addChannel({ name: "news" });
  fake.addRole("701", "Hacker", { mentionable: true });
});

const patches = () => fake.received.filter(({ route }) => route.startsWith("PATCH")).length;

/** Already in Discord, with somebody who can correct it. */
async function published(changes: object = {}) {
  const draft = await withDraft();
  const saved = await call(draft.headers, "PATCH", draft.path, {
    ...{ basedOn: 1, items: [] },
    post: {
      ...{ channelId: fake.channels[0]?.id, placement: "feed", language: "en" },
      ...{ text: "Doors open at 9", ...changes },
    },
  });
  expect(saved.statusCode, saved.body).toBe(200);
  const { revision } = (await approve(draft.approverHeaders, draft.path, 2)).json();
  const { senderHeaders } = await createSender();
  const asked = await publish(senderHeaders, draft.path, undefined, revision);
  expect(asked.statusCode, asked.body).toBe(202);
  const path = `${draft.path}/publications/${asked.json().id}/correct`;
  await work();
  const editor = await createUserWithCapabilities([
    CAMPAIGNS_READ,
    CAMPAIGNS_APPROVE,
    CAMPAIGNS_SEND,
  ]);
  const editorHeaders = asUser(editor);
  const correct = (body: object, basedOn: number | null = null, who = editorHeaders) =>
    call(who, "POST", path, { basedOn, ...body });
  const now = async (): Promise<CampaignPublication> =>
    (await call(editorHeaders, "GET", `${draft.path}/publications`)).json().items[0];
  expect(await now()).toMatchObject({ status: "published", correction: null });
  return { ...draft, senderHeaders, editor, correct, now };
}

async function inForum() {
  const forum = fake.addChannel({ type: 15, name: "talks", available_tags: [] });
  const thread = { title: "First steps", tagIds: [] };
  return published({ channelId: forum.id, thread });
}

const codeOf = (res: { json: () => { error: { details: { code: string } } } }) =>
  res.json().error.details.code;

const audited = async () =>
  (
    await pool.query(
      "SELECT action FROM audit_log WHERE action LIKE 'publication_correct%' ORDER BY id",
    )
  ).rows.map(({ action }) => action.replace("publication_", ""));

describe("correcting a post that is out (H53, #1420)", () => {
  it("is audited before Discord is asked, and is not in doubt meanwhile", async () => {
    const { correct, now } = await published();
    const server = fake as unknown as {
      answer: (route: string, ...rest: unknown[]) => Promise<unknown>;
    };
    const answer = server.answer.bind(fake);
    let during: unknown;
    const spy = vi.spyOn(server, "answer").mockImplementation(async (route, ...rest) => {
      if (route.startsWith("PATCH")) during = [await audited(), (await now()).correction];
      return answer(route, ...rest);
    });
    await correct({ text: "Doors open at 10" });
    spy.mockRestore();
    expect(during).toMatchObject([["correction_requested"], { isConfirmed: null }]);
    expect(await audited()).toEqual(["correction_requested", "corrected"]);
  });

  it("is in doubt when the process that asked never came back", async () => {
    const { correct, now } = await published();
    await correct({ text: "Doors open at 10" });
    await pool.query(
      "UPDATE campaign_publication_corrections SET is_confirmed = NULL, created_at = now() - interval '2 minutes'",
    );
    expect((await now()).correction).toMatchObject({ isConfirmed: false });
  });

  it("changes the same message, and keeps who was notified and what was sent first", async () => {
    const { correct, now, editor } = await published({ mentions: [{ kind: "role", id: "701" }] });
    const res = await correct({ text: "Doors open at 10" });
    expect(res.statusCode, res.body).toBe(200);
    expect(fake.messages).toMatchObject([
      {
        content: "Doors open at 10\n\n<@&701>",
        allowedMentions: { parse: [], roles: ["701"], users: [] },
      },
    ]);
    expect(await now()).toMatchObject({
      content: { text: "Doors open at 9" },
      correction: { text: "Doors open at 10", title: null, isConfirmed: true },
    });
    const { rows } = await pool.query(
      "SELECT actor_id, after FROM audit_log WHERE action = 'publication_corrected'",
    );
    expect(rows).toMatchObject([{ actor_id: editor }]);
    expect(JSON.stringify(rows)).not.toContain("Doors");
  });

  it("keeps allowing everyone in a post that notified them", async () => {
    fake.botPermissions |= PERMISSIONS.mentionEveryone;
    const { correct } = await published({ mentions: [{ kind: "all", id: "everyone" }] });
    const res = await correct({ text: "Leave the building, @here" });
    expect(res.statusCode, res.body).toBe(200);
    expect(fake.messages).toMatchObject([
      {
        content: "Leave the building, @\u200bhere\n\n@everyone",
        allowedMentions: { parse: ["everyone"], roles: [], users: [] },
      },
    ]);
  });

  it("changes the title and the text in a forum, also in a thread that was closed", async () => {
    const { correct } = await inForum();
    Object.assign(fake.threads[0] ?? {}, { archivedAt: Date.now() });
    const res = await correct({ text: "Bring a laptop", title: "Your first steps" });
    expect(res.statusCode, res.body).toBe(200);
    expect(fake.threads).toMatchObject([{ name: "Your first steps", archivedAt: null }]);
    expect(fake.messages).toMatchObject([{ content: "Bring a laptop" }]);
  });

  it("needs who can approve and who can publish, because nobody approves it after", async () => {
    const { correct, senderHeaders, approverHeaders } = await published();
    for (const who of [senderHeaders, approverHeaders]) {
      expect((await correct({ text: "Other" }, null, who)).statusCode).toBe(403);
    }
    expect(patches()).toBe(0);
  });

  it("asks nothing when the text is the same", async () => {
    const { correct } = await published();
    const res = await correct({ text: "Doors open at 9" });
    expect(res.json()).toMatchObject({ correction: null });
    expect(patches()).toBe(0);
  });

  it("refuses what Discord would, before asking", async () => {
    const { correct } = await published();
    const long = await correct({ text: "a".repeat(2001) });
    expect(long.statusCode).toBe(409);
    expect(long.json().error.details.problems).toMatchObject([{ reason: "text_too_long" }]);
    expect(codeOf(await correct({ text: "Other", title: "A title" }))).toBe(
      "campaign_publication_not_correctable",
    );
    expect(patches()).toBe(0);
  });

  it("keeps the first of two people, and lets the second one see it", async () => {
    const { correct, now } = await published();
    const both = await Promise.all([correct({ text: "One" }), correct({ text: "Two" })]);
    expect(both.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
    const refused = both.find(({ statusCode }) => statusCode === 409);
    expect(refused && codeOf(refused)).toBe("campaign_publication_corrected");
    const { correction } = await now();
    expect(fake.messages).toMatchObject([{ content: correction?.text }]);
    expect((await correct({ text: "Three" }, correction?.id)).statusCode).toBe(200);
    expect(fake.messages).toMatchObject([{ content: "Three" }]);
  });

  it.each([
    "publish_then_cut",
    "cut",
  ] as const)("can be asked again when the answer is lost (%s)", async (fault) => {
    const { correct } = await published();
    fake.failNext("PATCH /channels", fault);
    const lost = await correct({ text: "Doors open at 10" });
    expect(lost.statusCode, lost.body).toBe(200);
    expect(lost.json().correction).toMatchObject({ isConfirmed: false });
    expect(await audited()).toEqual(["correction_requested", "correction_unknown"]);
    const again = await correct({ text: "Doors open at 10" }, lost.json().correction.id);
    expect(again.json().correction).toMatchObject({ isConfirmed: true });
    expect(fake.messages).toMatchObject([{ content: "Doors open at 10" }]);
  });

  it("is in doubt when the title changed and the text did not", async () => {
    const { correct } = await inForum();
    fake.failNext(`PATCH /channels/${fake.threads[0]?.id}/messages`, { status: 400 });
    const res = await correct({ text: "Bring a laptop", title: "Your first steps" });
    expect(res.json().correction).toMatchObject({ isConfirmed: false });
  });

  it.each([
    "cut",
    { status: 429 },
  ] as const)("is in doubt when the title changed and then Discord stops answering (%j)", async (fault) => {
    const { correct, now } = await inForum();
    const messages = `/channels/${fake.threads[0]?.id}/messages`;
    fake.failNext(`PATCH ${messages}`, { status: 403 });
    fake.failNext(`GET ${messages}`, fault);
    await correct({ text: "Bring a laptop", title: "Your first steps" });
    expect((await now()).correction).toMatchObject({
      ...{ title: "Your first steps", isConfirmed: false },
    });
  });

  it("says that the post is gone, or that nobody can write there", async () => {
    const { correct, now } = await inForum();
    Object.assign(fake.threads[0] ?? {}, { isLocked: true });
    const body = { text: "Bring a laptop", title: "First steps" };
    expect(codeOf(await correct(body))).toBe("social_content_rejected");
    Object.assign(fake, { threads: [], messages: [] });
    expect(codeOf(await correct(body))).toBe("campaign_publication_gone");
    expect(await now()).toMatchObject({ correction: null });
    const refused = ["correction_requested", "correction_refused"];
    expect(await audited()).toEqual([...refused, ...refused]);
  });

  it("says how long to wait after too many titles", async () => {
    const { correct, now } = await inForum();
    const headers = { "retry-after": "600" };
    fake.failNext("PATCH /channels", { status: 429, headers, body: { retry_after: 600 } });
    const res = await correct({ text: "Bring a laptop", title: "Another" });
    expect(res.statusCode).toBe(503);
    expect(codeOf(res)).toBe("social_rate_limited");
    expect(res.headers["retry-after"]).toBe("600");
    expect(await now()).toMatchObject({ correction: null });
  });

  it("changes nothing in an archived campaign", async () => {
    const { correct, headers, id } = await published();
    await call(headers, "POST", `/${id}/archive`);
    expect(codeOf(await correct({ text: "Other" }))).toBe("campaign_archived");
    expect(patches()).toBe(0);
  });
});

it("cannot correct a post of a network that does not allow it (#1420)", async () => {
  const { path, publication } = await world.published();
  const headers = asUser(
    await createUserWithCapabilities([CAMPAIGNS_READ, CAMPAIGNS_APPROVE, CAMPAIGNS_SEND]),
  );
  const own = `${path}/publications/${publication.id}/correct`;
  const res = await call(headers, "POST", own, { text: "Other", basedOn: null });
  expect(res.statusCode).toBe(409);
  expect(codeOf(res)).toBe("campaign_publication_not_correctable");
});
