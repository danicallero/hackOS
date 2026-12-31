import "./env.js";
import { randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { Readable } from "node:stream";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  PublishInput,
  SocialProviderError,
} from "../../src/modules/campaigns/social/provider.js";
import { createZernioProvider } from "../../src/modules/campaigns/social/zernio.js";
import { FakeSocialProvider, type Fault, zernioError } from "./fake-social-provider.js";

const fake = new FakeSocialProvider();
let provider: ReturnType<typeof createZernioProvider>;
let logged: ReturnType<typeof vi.spyOn>;

beforeAll(() => fake.start());
afterAll(() => fake.stop());
beforeEach(() => {
  fake.reset();
  fake.connect();
  provider = createZernioProvider(fake.settings());
  logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  return () => logged.mockRestore();
});

const open = () => Promise.reject(new Error("Zernio takes the files before the post"));
const POSTER = { type: "image/png", reference: "https://media.example/poster.png", open } as const;
const REEL = { type: "video/mp4", reference: "https://media.example/reel.mp4", open } as const;

const attempt = (overrides: Partial<PublishInput> = {}): PublishInput => ({
  key: randomUUID(),
  channelId: "account-1",
  placement: "feed",
  text: "Applications are open",
  media: [{ ...POSTER, altText: "Poster of the event" }],
  inDoubt: false,
  ...overrides,
});

async function errorOf(promise: Promise<unknown>): Promise<SocialProviderError> {
  try {
    await promise;
  } catch (error) {
    return error as SocialProviderError;
  }
  throw new Error("It should have failed");
}

const publishError = (overrides: Partial<PublishInput> = {}) =>
  errorOf(provider.publish(attempt(overrides)));

/** An address where nobody listens. */
async function closedPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  await new Promise((resolve) => server.close(resolve));
  return port;
}

describe("publishing (#1420)", () => {
  it("sends one post for one channel, now, with the key in both places", async () => {
    const input = attempt();
    const post = await provider.publish(input);
    expect(post).toEqual({
      providerPostId: "post-1",
      state: "accepted",
      url: null,
      failure: null,
    });
    const [request] = fake.requests("POST /posts");
    expect(request?.headers["idempotency-key"]).toBe(input.key);
    expect(JSON.parse(String(request?.body))).toEqual({
      publishNow: true,
      externalId: input.key,
      content: "Applications are open",
      mediaItems: [{ type: "image", url: POSTER.reference, altText: "Poster of the event" }],
      platforms: [{ platform: "instagram", accountId: "account-1" }],
    });
  });

  it("links the accounts that the text names", async () => {
    fake.accounts[0] = { ...fake.connect({ platform: "linkedin" }), id: "account-1" };
    const text = "Thanks @Acme (Spain) and @Ana";
    const mentions = [
      { kind: "company", id: "urn:li:organization:1", name: "Acme (Spain)" },
    ] as const;
    await provider.publish(attempt({ text, mentions: [...mentions] }));
    const [request] = fake.requests("POST /posts");
    expect(JSON.parse(String(request?.body)).content).toBe(
      "Thanks @[Acme (Spain)](urn:li:organization:1) and @Ana",
    );
  });

  it("answers a retry with the first post instead of a second one", async () => {
    const input = attempt();
    fake.failNext("POST /posts", "publish_then_cut");
    expect((await errorOf(provider.publish(input))).code).toBe("outcome_unknown");
    const post = await provider.publish({ ...input, inDoubt: true });
    expect(post).toMatchObject({ providerPostId: "post-1", state: "accepted" });
    expect(fake.posts).toHaveLength(1);
  });

  it.each<[string, Partial<PublishInput>, string]>([
    ["a story", { placement: "story", text: "" }, "story"],
    ["a reel", { placement: "reel", media: [REEL] }, "undefined"],
  ])("publishes %s", async (_name, overrides, contentType) => {
    await provider.publish(attempt(overrides));
    const { platforms } = JSON.parse(String(fake.requests("POST /posts")[0]?.body));
    expect(String(platforms[0].platformOptions?.contentType)).toBe(contentType);
  });

  it.each<[string, string, Partial<PublishInput>]>([
    ["a video as an Instagram feed post", "instagram", { media: [REEL] }],
    ["an image as a reel", "instagram", { placement: "reel" }],
    ["two files as a story", "instagram", { placement: "story", media: [POSTER, POSTER] }],
    ["a story on LinkedIn", "linkedin", { placement: "story" }],
    ["anything on another network", "tiktok", {}],
  ])("refuses %s before publishing", async (_name, platform, overrides) => {
    fake.accounts[0] = { ...fake.connect({ platform }), id: "account-1" };
    expect((await publishError(overrides)).code).toBe("content_rejected");
    expect(fake.requests("POST /posts")).toHaveLength(0);
  });

  it.each([
    ["400", "invalid_field_value", "content_rejected"],
    ["409", "duplicate_content", "content_rejected"],
    ["413", "payload_too_large", "content_rejected"],
    ["404", "account_not_found", "channel_disconnected"],
    ["409", "account_parked", "channel_disconnected"],
    ["422", "account_restricted", "channel_disconnected"],
    ["402", "insufficient_balance", "payment_required"],
    ["402", "invalid_resource_state", "payment_required"],
  ])("takes a documented refusal, %s %s, as not published", async (status, code, expected) => {
    fake.failNext("POST /posts", zernioError(Number(status), code, "Why it was\nrefused"));
    const error = await publishError();
    expect(error).toMatchObject({ code: expected, details: { reason: "Why it was refused" } });
  });

  const DOUBTS: [string, Fault][] = [
    ["a connection cut without an answer", "cut"],
    ["an answer cut half way", "cut_half_way"],
    ["no answer in time", "hang"],
    ["a 500", zernioError(500, "internal_error")],
    ["a 502 from the network", zernioError(502, "platform_api_error")],
    ["a 503 that asks to wait", zernioError(503, "temporarily_unavailable")],
    ["a 504", zernioError(504, "provider_unavailable")],
    ["a refusal relayed from the network", zernioError(400, "platform_api_error")],
    ["a 429 relayed from the network", zernioError(429, "platform_api_error")],
    ["the key used with another body", zernioError(422, "idempotency_key_reused")],
    ["the first request still running", zernioError(409, "idempotency_conflict")],
    ["a code nobody documented", zernioError(400, "brand_new_code")],
    ["a known code with another status", zernioError(500, "invalid_field_value")],
    ["an error page", { status: 400, body: "<html>Bad request</html>" }],
    ["a redirect", { status: 307, headers: { location: "https://elsewhere.example/posts" } }],
    ["a success that is not JSON", { status: 202, body: "OK" }],
    ["a success without a post", { status: 202, body: { ok: true } }],
  ];

  it.each(DOUBTS)("never takes %s as not published", async (_name, fault) => {
    provider = createZernioProvider(fake.settings({ callTimeoutMs: 400 }));
    fake.failNext("POST /posts", fault);
    expect((await publishError()).code).toBe("outcome_unknown");
    expect(fake.requests("POST /posts")).toHaveLength(1);
  });

  it("does not take the answer about another post", async () => {
    await provider.publish(attempt());
    const other = {
      ...fake.posts[0],
      platforms: [{ accountId: "account-1", ...fake.posts[0]?.leg }],
    };
    fake.failNext("POST /posts", { status: 202, body: { ...other, status: "publishing" } });
    expect((await publishError({ text: "Another" })).code).toBe("outcome_unknown");
  });

  it("stops reading an answer over the limit", async () => {
    const input = attempt();
    const { providerPostId: id } = await provider.publish(input);
    const platforms = [{ accountId: "account-1", ...fake.posts[0]?.leg }];
    const answer = { id, status: "publishing", externalId: input.key, platforms };
    const publishWith = (padding: string) => {
      fake.failNext("POST /posts", { status: 202, body: { ...answer, padding } });
      return provider.publish(input);
    };
    expect((await publishWith("x")).providerPostId).toBe(id);
    const error = await errorOf(publishWith("x".repeat(1024 * 1024)));
    expect(error.code).toBe("outcome_unknown");
  });

  it("does not follow a redirect", async () => {
    const location = `${fake.origin}/v2/elsewhere`;
    fake.failNext("POST /posts", { status: 307, headers: { location } });
    await publishError();
    expect(fake.requests("POST /elsewhere")).toHaveLength(0);
  });

  it.each([
    ["seconds", { "retry-after": "42" }, 42],
    ["nothing", {}, undefined],
    ["something unreadable", { "retry-after": "soon" }, undefined],
  ])("waits when it is told to, with %s in the header", async (_name, headers, expected) => {
    fake.failNext("POST /posts", { ...zernioError(429, "rate_limited"), headers });
    const { code, details } = await publishError();
    expect(code).toBe("rate_limited");
    expect(details.retryAfterSeconds).toBe(expected);
  });

  it("reads a date in Retry-After", async () => {
    const headers = { "retry-after": new Date(Date.now() + 90_000).toUTCString() };
    fake.failNext("POST /posts", { ...zernioError(429, "rate_limited"), headers });
    const seconds = (await publishError()).details.retryAfterSeconds ?? 0;
    expect(seconds).toBeGreaterThan(80);
    expect(seconds).toBeLessThanOrEqual(90);
  });

  it.each<[string, Fault]>([
    ["a duplicate", zernioError(409, "duplicate_content")],
    ["a disconnected account", zernioError(422, "account_restricted")],
    ["a refused key", zernioError(401, "invalid_credentials")],
    ["a limit", zernioError(429, "rate_limited")],
  ])("keeps the doubt of an earlier call after %s", async (_name, fault) => {
    fake.failNext("POST /posts", fault);
    expect((await publishError({ inDoubt: true })).code).toBe("outcome_unknown");
  });

  it("keeps the doubt when the account was disconnected in between", async () => {
    fake.accounts[0] = { ...fake.connect({ needsReconnection: true }), id: "account-1" };
    expect((await publishError()).code).toBe("channel_disconnected");
    expect((await publishError({ inDoubt: true })).code).toBe("outcome_unknown");
  });

  it("knows nothing was published when the connection never opened", async () => {
    const apiUrl = `http://127.0.0.1:${await closedPort()}/v2`;
    provider = createZernioProvider(fake.settings({ apiUrl }));
    expect((await publishError()).code).toBe("provider_unavailable");
  });

  it.each<[string, Fault]>([
    ["cut", "cut"],
    ["down", zernioError(503, "temporarily_unavailable")],
    ["unreadable", { status: 200, body: "{}" }],
  ])("publishes nothing when the check of the channel is %s", async (_name, fault) => {
    fake.failNext("GET /accounts/:id", fault);
    expect((await publishError()).code).toBe("provider_unavailable");
    expect(fake.requests("POST /posts")).toHaveLength(0);
  });

  it.each([
    ["another environment's profile", { id: "profile-here", name: "os.example.com" }],
    ["an account of another profile", { id: "profile-there", name: "localhost:3001" }],
    ["an account without a profile", null],
  ])("never publishes with %s", async (_name, profile) => {
    fake.accounts[0] = { ...fake.connect({ profile }), id: "account-1" };
    const error = await publishError();
    expect(error).toMatchObject({
      code: "provider_not_configured",
      details: { configuration: { variable: "ZERNIO_PROFILE_ID", problem: "other_environment" } },
    });
    expect(fake.requests("POST /posts")).toHaveLength(0);
  });

  it("keeps the key and the provider's text out of messages and logs", async () => {
    const { apiKey } = fake.settings();
    const message = `Bearer ${apiKey} cannot post "Applications are open"`;
    fake.failNext("POST /posts", zernioError(400, "invalid_field_value", message));
    const error = await publishError();
    expect(error.details.reason).toBe('Bearer [secret] cannot post "Applications are open"');
    expect(error.message).toBe("The social provider refused the content");
    expect(logged.mock.calls).toEqual([["[social] publish failed: HTTP 400 invalid_field_value"]]);
  });
});

describe("the result of a post (#1420)", () => {
  async function settled(status: string, category?: string) {
    const input = attempt();
    await provider.publish(input);
    fake.settle(input.key, status, category ? { message: "Too long", category } : null);
    const found = await provider.findPost({ key: input.key });
    if (found.outcome !== "found") throw new Error(found.outcome);
    return found.post;
  }

  it.each([
    ["processing", undefined, "accepted"],
    ["uploading", undefined, "accepted"],
    ["published", undefined, "published"],
    ["cancelled", undefined, "unknown"],
    ["something_new", undefined, "unknown"],
    ["failed", undefined, "unknown"],
    ["failed", "platform_error", "unknown"],
    ["failed", "system_error", "unknown"],
    ["failed", "unknown", "unknown"],
    ["failed", "user_content", "failed"],
  ])("reads %s (%s) as %s", async (status, category, expected) => {
    expect((await settled(status, category)).state).toBe(expected);
  });

  it.each([
    ["auth_expired", "channel_disconnected"],
    ["platform_rejected", "content_rejected"],
    ["platform_rate_limit", "rate_limited"],
  ])("explains a failure of kind %s", async (category, code) => {
    expect((await settled("failed", category)).failure).toEqual({ code, reason: "Too long" });
  });

  it("gives the address of a published post", async () => {
    expect((await settled("published")).url).toBe("https://social.example/post-1");
  });

  it("reports a failure the first answer already brings, even in doubt", async () => {
    const input = attempt();
    await provider.publish(input);
    fake.settle(input.key, "failed", { message: "Too long", category: "user_content" });
    const error = await errorOf(provider.publish({ ...input, inDoubt: true }));
    expect(error).toMatchObject({
      code: "content_rejected",
      details: { reason: "Too long", providerPostId: "post-1" },
    });
  });

  it("finds a post by its id and says not found only when it can tell", async () => {
    const input = attempt();
    const { key } = input;
    expect(await provider.findPost({ key })).toEqual({ outcome: "not_found" });
    const { providerPostId } = await provider.publish(input);
    const byId = await provider.findPost({ key, providerPostId });
    expect(byId).toMatchObject({ outcome: "found", post: { providerPostId } });
    for (const query of [
      { key, providerPostId: "removed-there" },
      { key: randomUUID(), providerPostId },
    ]) {
      expect(await provider.findPost(query)).toEqual({ outcome: "inconclusive" });
    }
  });

  const emptyPage = (nextCursor: string | null) => ({
    status: 200,
    body: { data: [], pagination: { nextCursor, hasMore: true } },
  });

  it("follows empty pages and gives up without saying not found", async () => {
    const input = attempt();
    await provider.publish(input);
    fake.failNext("GET /posts", emptyPage("next"));
    expect((await provider.findPost({ key: input.key })).outcome).toBe("found");
    expect(fake.requests("GET /posts")[1]?.query.get("cursor")).toBe("next");
    fake.failNext("GET /posts", emptyPage(null));
    expect(await provider.findPost({ key: input.key })).toEqual({ outcome: "inconclusive" });
    fake.failNext("GET /posts", ...Array.from({ length: 5 }, () => emptyPage("more")));
    expect(await provider.findPost({ key: input.key })).toEqual({ outcome: "inconclusive" });
  });

  it("does not choose between two posts with the same key", async () => {
    const input = attempt();
    await provider.publish(input);
    fake.posts.push({ ...(fake.posts[0] as (typeof fake.posts)[number]), id: "post-2" });
    expect(await provider.findPost({ key: input.key })).toEqual({ outcome: "inconclusive" });
  });

  it.each<[Fault, string]>([
    ["cut", "provider_unavailable"],
    [zernioError(500, "internal_error"), "provider_unavailable"],
    [zernioError(429, "rate_limited"), "rate_limited"],
  ])("fails instead of answering when the search gets %j", async (fault, code) => {
    fake.failNext("GET /posts", fault);
    expect((await errorOf(provider.findPost({ key: randomUUID() }))).code).toBe(code);
  });
});

describe("uploading media (#1420)", () => {
  const MEGABYTE = 1024 * 1024;

  function video(megabytes: number) {
    let produced = 0;
    function* chunks() {
      for (; produced < megabytes; produced++) yield Buffer.alloc(MEGABYTE, produced);
    }
    const stream = Readable.from(chunks(), { objectMode: false, highWaterMark: MEGABYTE });
    return { stream, size: megabytes * MEGABYTE, produced: () => produced };
  }

  const upload = ({ stream, size }: { stream: Readable; size: number }) =>
    provider.uploadMedia({ type: "video/mp4", size, open: async () => stream });

  it("streams the file with its length, without the key or its real name", async () => {
    const source = video(20);
    const media = await upload(source);
    expect(media).toEqual({ type: "video/mp4", reference: "https://media.example/upload-1" });
    expect(fake.files.get("upload-1")?.byteLength).toBe(source.size);
    const [sent] = fake.requests("PUT /storage/:id");
    expect(sent?.headers["content-length"]).toBe(String(source.size));
    expect(sent?.headers.authorization).toBeUndefined();
    expect(JSON.parse(String(fake.requests("POST /media/uploads")[0]?.body))).toEqual({
      filename: "media.mp4",
      contentType: "video/mp4",
      size: source.size,
    });
  });

  it("opens the file only when the provider is ready", async () => {
    fake.failNext("POST /media/uploads", zernioError(400, "invalid_field_value"));
    const open = vi.fn();
    const error = await errorOf(provider.uploadMedia({ type: "video/mp4", size: 1, open }));
    expect(error.code).toBe("content_rejected");
    expect(open).not.toHaveBeenCalled();
  });

  it.each<[string, Fault]>([
    ["cut", "cut"],
    ["refused", { status: 403 }],
    ["sent elsewhere", { status: 307, headers: { location: "https://elsewhere.example" } }],
  ])("closes the file when the upload is %s", async (_name, fault) => {
    fake.failNext("PUT /storage/:id", fault);
    const source = video(2);
    expect((await errorOf(upload(source))).code).toBe("provider_unavailable");
    expect(source.stream.destroyed).toBe(true);
  });

  it("closes the file when the storage cannot be reached", async () => {
    const uploadUrl = `http://127.0.0.1:${await closedPort()}/file`;
    const body = { id: "upload-1", uploadUrl, url: REEL.reference };
    fake.failNext("POST /media/uploads", { status: 201, body });
    const source = video(2);
    expect((await errorOf(upload(source))).code).toBe("provider_unavailable");
    expect(source.stream.destroyed).toBe(true);
  });

  it("refuses a file shorter than announced", async () => {
    const source = video(1);
    const error = await errorOf(upload({ stream: source.stream, size: source.size + 1 }));
    expect(error.code).toBe("provider_unavailable");
    expect(fake.files.size).toBe(0);
  });

  it("gives the file more time than a call, not for ever", async () => {
    provider = createZernioProvider(fake.settings({ callTimeoutMs: 5_000, uploadTimeoutMs: 300 }));
    fake.failNext("PUT /storage/:id", "hang");
    const source = video(1);
    expect((await errorOf(upload(source))).code).toBe("provider_unavailable");
    expect(source.stream.destroyed).toBe(true);
  });

  it("does not send the file to an address with another protocol", async () => {
    const body = { id: "upload-1", uploadUrl: "ftp://storage.example/a", url: POSTER.reference };
    fake.failNext("POST /media/uploads", { status: 201, body });
    const open = vi.fn();
    const error = await errorOf(provider.uploadMedia({ type: "video/mp4", size: 1, open }));
    expect(error.code).toBe("provider_unavailable");
    expect(open).not.toHaveBeenCalled();
  });
});

describe("webhook deliveries (#1420)", () => {
  const published = {
    type: "post.published",
    object: { id: "post-1", externalId: "key-1", status: "published" },
  };
  const read = ({ rawBody, headers }: ReturnType<typeof fake.delivery>) =>
    provider.readWebhook(rawBody, headers);

  it("reads a signed delivery about a post", () => {
    const delivery = fake.delivery(published);
    expect(read(delivery)).toEqual({
      id: delivery.headers["webhook-id"],
      post: { providerPostId: "post-1", key: "key-1" },
    });
  });

  it("reads a shortened delivery, which only has the post's id", () => {
    const object = { id: "post-1", type: "post" };
    expect(read(fake.delivery({ ...published, object })).post).toEqual({
      providerPostId: "post-1",
      key: null,
    });
  });

  it("accepts one good signature among several, and a secret set by hand", () => {
    const delivery = fake.delivery(published);
    const signature = delivery.headers["webhook-signature"];
    delivery.headers["webhook-signature"] = `v1a,b2xk v1,b2xk ${signature}`;
    expect(read(delivery).post).not.toBeNull();
    const secret = "chosen by a person";
    provider = createZernioProvider(fake.settings({ webhookSecret: secret }));
    expect(read(fake.delivery(published, { secret })).post).not.toBeNull();
  });

  it.each([
    ["a sample", { ...published, test: true as const }],
    ["another kind of event", { type: "account.disconnected", object: { id: "account-1" } }],
    ["a post made outside", { type: "post.external.created", object: { id: "native-1" } }],
  ])("verifies %s and reports no post", (_name, event) => {
    expect(read(fake.delivery(event)).post).toBeNull();
  });

  const minutes = (count: number) => Date.now() + count * 60_000;

  it.each([
    ["another secret", () => fake.delivery(published, { secret: "whsec_b3RoZXI=" })],
    ["an old one", () => fake.delivery(published, { sentAt: minutes(-6) })],
    ["one from the future", () => fake.delivery(published, { sentAt: minutes(6) })],
    ["another id in the body", () => fake.delivery(published, { bodyId: "other" })],
    [
      "a changed body",
      () => {
        const { rawBody, headers } = fake.delivery(published);
        return { headers, rawBody: Buffer.concat([rawBody, Buffer.from(" ")]) };
      },
    ],
    [
      "a new date on an old signature",
      () => {
        const { rawBody, headers } = fake.delivery(published, { sentAt: minutes(-60) });
        const now = String(Math.floor(Date.now() / 1000));
        return { rawBody, headers: { ...headers, "webhook-timestamp": now } };
      },
    ],
    [
      "no signature",
      () => {
        const { rawBody, headers } = fake.delivery(published);
        return { rawBody, headers: { ...headers, "webhook-signature": "" } };
      },
    ],
  ])("refuses a delivery with %s", (_name, delivery) => {
    expect(() => read(delivery())).toThrow("The webhook delivery is not valid");
  });

  it("names the missing secret", () => {
    provider = createZernioProvider(fake.settings({ webhookSecret: undefined }));
    expect(() => read(fake.delivery(published))).toThrow(
      expect.objectContaining({
        code: "provider_not_configured",
        details: { configuration: { variable: "ZERNIO_WEBHOOK_SECRET", problem: "missing" } },
      }),
    );
  });
});
