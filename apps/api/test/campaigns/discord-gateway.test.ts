import "./env.js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  type GatewaySettings,
  stayOnline,
} from "../../src/modules/campaigns/social/discord-gateway.js";
import { FAKE_TOKEN } from "./fake-discord.js";
import { FakeDiscordGateway } from "./fake-discord-gateway.js";

let fake: FakeDiscordGateway;
let stop: () => Promise<void>;
let logged: string[];

const QUICK = { backoffMs: 20, maxBackoffMs: 100, stableMs: 60_000, helloMs: 2_000, stopMs: 500 };

function start(timing: GatewaySettings["timing"] = {}, token = FAKE_TOKEN): void {
  stop = stayOnline({
    ...{ apiUrl: fake.url, token, webUrl: "https://hackos.example" },
    timing: { ...QUICK, ...timing },
  });
}

const onlineTimes = () => logged.filter((line) => line === "[discord] online").length;
const isOnline = (times = 1) => expect.poll(onlineTimes, { timeout: 5_000 }).toBe(times);
const quiet = () => new Promise((resolve) => setTimeout(resolve, 400));

beforeEach(async () => {
  fake = new FakeDiscordGateway();
  await fake.start();
  stop = async () => undefined;
  logged = [];
  for (const level of ["log", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation((line) => void logged.push(String(line)));
  }
});

afterEach(async () => {
  await stop();
  await fake.stop();
  vi.restoreAllMocks();
  expect(logged.join("\n")).not.toContain(FAKE_TOKEN);
});

it("identifies as online, without asking for any event", async () => {
  start();
  await isOnline();
  expect(fake.connections).toHaveLength(1);
  expect(fake.last).toMatchObject({ path: "/", query: { v: "10", encoding: "json" } });
  expect(fake.sent(2)).toMatchObject([
    { d: { token: FAKE_TOKEN, intents: 0, presence: { status: "online", afk: false } } },
  ]);
});

it("sends heartbeats with the last sequence", async () => {
  fake.heartbeatMs = 50;
  start();
  await isOnline();
  await expect.poll(() => fake.sent(1).length).toBeGreaterThan(3);
  expect(fake.sent(1).at(-1)).toEqual({ op: 1, d: 1 });
  expect(fake.connections).toHaveLength(1);
});

it("answers a heartbeat that Discord asks for without waiting for its turn", async () => {
  vi.spyOn(Math, "random").mockReturnValue(0.9);
  start();
  await isOnline();
  fake.say(0, {}, { s: 7, t: "ANYTHING" });
  fake.say(1);
  await expect.poll(() => fake.sent(1)).toEqual([{ op: 1, d: 7 }]);
});

it("leaves a connection that stops answering heartbeats, and resumes the session", async () => {
  fake.heartbeatMs = 50;
  start();
  await isOnline();
  fake.acknowledges = false;
  await expect.poll(() => fake.connections.length).toBe(2);
  fake.acknowledges = true;
  await expect.poll(() => fake.connections[0]?.closedWith).toBe(4000);
  await expect.poll(() => fake.sent(6).length).toBeGreaterThan(0);
  expect(fake.sent(2)).toHaveLength(1);
});

it.each([
  ["Discord asks to reconnect", () => fake.say(7)],
  ["the session can be resumed", () => fake.say(9, true)],
  ["the connection is cut", () => fake.last.socket.terminate()],
  ["it closes with a code that allows it", () => fake.last.socket.close(4000)],
])("resumes at the address Discord gave when %s", async (_case, interrupt) => {
  start();
  await isOnline();
  fake.say(0, {}, { s: 5, t: "ANYTHING" });
  interrupt();
  await isOnline(2);
  expect(fake.last.path).toBe("/resume");
  expect(fake.last.query).toEqual({ v: "10", encoding: "json" });
  expect(fake.sent(6)).toEqual([
    { op: 6, d: { token: FAKE_TOKEN, session_id: "session-1", seq: 5 } },
  ]);
  expect(fake.sent(2)).toHaveLength(1);
  expect(fake.asked).toHaveLength(1);
});

it.each([
  ["Discord no longer knows it", () => fake.forgetAndReconnect()],
  ["Discord says it is not valid", () => fake.say(9, false)],
  ["it timed out", () => fake.last.socket.close(4009)],
])("starts another session when %s", async (_case, interrupt) => {
  start();
  await isOnline();
  interrupt();
  await isOnline(2);
  expect(fake.last.path).toBe("/");
  expect(fake.sent(2)).toHaveLength(2);
});

it.each([4004, 4010, 4011, 4012, 4013, 4014])("does not try again after %i", async (code) => {
  fake.closeNext = [code];
  start();
  await expect.poll(() => logged.join()).toContain(`offline until the next start`);
  await quiet();
  expect(fake.connections).toHaveLength(1);
  expect(fake.asked).toHaveLength(1);
});

it("does not try again with a token that Discord refuses", async () => {
  start({}, "another-token");
  await expect.poll(() => logged.join()).toContain("offline until the next start");
  await quiet();
  expect(fake.asked).toHaveLength(1);
  expect(fake.connections).toHaveLength(0);
  expect(logged.join()).not.toContain("another-token");
});

it("waits longer after each failure, up to a limit", async () => {
  vi.spyOn(Math, "random").mockReturnValue(1);
  fake.closeNext = Array(5).fill(4000);
  start({ backoffMs: 50, maxBackoffMs: 200 });
  await isOnline();
  const waits = fake.asked.slice(1).map((at, index) => at - (fake.asked[index] ?? 0));
  expect(waits).toHaveLength(5);
  for (const [index, atLeast] of [50, 100, 200, 200, 200].entries()) {
    expect(waits[index]).toBeGreaterThanOrEqual(atLeast - 5);
  }
  expect(waits.at(-1)).toBeLessThan(400);
});

it("forgets the failures only after a session that lasts", async () => {
  vi.spyOn(Math, "random").mockReturnValue(1);
  start({ backoffMs: 50, maxBackoffMs: 10_000, stableMs: 0 });
  for (const times of [1, 2, 3, 4]) {
    await isOnline(times);
    fake.say(9, false);
  }
  await isOnline(5);
  expect((fake.asked.at(-1) ?? 0) - (fake.asked.at(-2) ?? 0)).toBeLessThan(400);
});

it("does not start a session when few are left for the day", async () => {
  Object.assign(fake, { startsLeft: 100, resetAfterMs: 300 });
  start();
  await expect.poll(() => fake.asked.length).toBe(1);
  fake.startsLeft = 1000;
  await isOnline();
  expect((fake.asked[1] ?? 0) - (fake.asked[0] ?? 0)).toBeGreaterThanOrEqual(295);
  expect(fake.sent(2)).toHaveLength(1);
});

it("keeps trying when Discord fails, and waits as long as it asks", async () => {
  fake.refusals = [{ status: 500 }, { status: 429, headers: { "retry-after": "1" } }];
  start();
  await isOnline();
  expect(fake.asked).toHaveLength(3);
  expect((fake.asked[2] ?? 0) - (fake.asked[1] ?? 0)).toBeGreaterThanOrEqual(995);
});

it("tries again when Discord accepts the connection and says nothing", async () => {
  fake.greets = false;
  start({ helloMs: 100 });
  await expect.poll(() => fake.connections.length).toBe(2);
  fake.greets = true;
  await isOnline();
});

it("survives a message it does not understand", async () => {
  start();
  await isOnline();
  fake.last.socket.send("not json");
  await isOnline(2);
});

it("starts over when the connection cannot even be opened", async () => {
  start();
  await isOnline();
  const { url } = fake;
  await fake.stop();
  await expect.poll(() => logged.join()).toContain("connection failed");
  fake = new FakeDiscordGateway();
  await fake.start(Number(new URL(url).port));
  await isOnline(2);
  expect(fake.sent(2)).toHaveLength(1);
});

it("goes offline at once when it stops, and does not come back", async () => {
  start();
  await isOnline();
  const before = Date.now();
  await stop();
  expect(Date.now() - before).toBeLessThan(300);
  await expect.poll(() => fake.last.closedWith).toBe(1000);
  await quiet();
  expect(fake.connections).toHaveLength(1);
});

it("does not hold the shutdown when Discord does not answer the goodbye", async () => {
  start({ stopMs: 100 });
  await isOnline();
  fake.last.socket.pause();
  const before = Date.now();
  await stop();
  expect(Date.now() - before).toBeLessThan(400);
});

it("stops while it waits to try again", async () => {
  fake.refusals = [{ status: 500 }];
  start({ backoffMs: 60_000, maxBackoffMs: 60_000 });
  await expect.poll(() => logged.join()).toContain("connecting again");
  const before = Date.now();
  await stop();
  expect(Date.now() - before).toBeLessThan(300);
  expect(fake.asked).toHaveLength(1);
});
