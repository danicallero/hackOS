import { createHmac, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { ZernioSettings } from "../../src/modules/campaigns/social/zernio.js";

/** A local stand-in for Zernio's API v2 (https://zernio.com/openapi-v2.json): nothing leaves here. */

export const FAKE_PROFILE = { id: "profile-here", name: "localhost:3001" };

const API_KEY = "sk_fake_key_for_tests";
const WEBHOOK_SECRET = `whsec_${Buffer.from("fake webhook key for the tests!!").toString("base64")}`;

export interface FakeAccount {
  id: string;
  platform: string;
  displayName: string | null;
  username: string;
  status: string;
  platformStatus: string;
  isActive: boolean;
  needsReconnection: boolean;
  profile: { id: string; name: string } | null;
}

interface FakePost {
  id: string;
  externalId: string;
  body: string;
  accountId: string;
  leg: { status: string; platformPostUrl: string | null; error: unknown };
}

export interface Received {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: IncomingMessage["headers"];
  body: Buffer;
}

/** What the next matching request gets instead of the normal answer. */
export type Fault =
  | { status: number; body?: unknown; headers?: Record<string, string> }
  | "cut"
  | "cut_half_way"
  | "hang"
  /** The post is saved and the answer is lost: the case that duplicates posts. */
  | "publish_then_cut";

type Answer = { status: number; body?: unknown; headers?: Record<string, string> };

export const zernioError = (status: number, code: string, message = `Fake ${code}`) => ({
  status,
  body: { error: { code, message, type: "invalid_request_error", retryable: false } },
});

const page = (data: unknown[], nextCursor: string | null = null) => ({
  status: 200,
  body: { data, pagination: { nextCursor, hasMore: nextCursor !== null } },
});

async function bytesOf(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

export class FakeSocialProvider {
  readonly accounts: FakeAccount[] = [];
  /** What LinkedIn knows, by the address asked for. */
  readonly profiles = new Map<string, { urn: string; type: string; displayName: string }>();
  readonly posts: FakePost[] = [];
  readonly received: Received[] = [];
  readonly files = new Map<string, Buffer>();
  private readonly faults: { route: string; fault: Fault }[] = [];
  private readonly hooks: { route: string; run: () => Promise<unknown> }[] = [];
  private readonly server: Server;

  constructor() {
    this.server = createServer((req, res) => {
      this.handle(req, res).catch(() => res.destroy());
    });
  }

  async start(): Promise<void> {
    await new Promise<void>((resolve) => this.server.listen(0, "127.0.0.1", resolve));
  }

  async stop(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise((resolve) => this.server.close(resolve));
  }

  reset(): void {
    for (const list of [this.accounts, this.posts, this.received, this.faults, this.hooks])
      list.length = 0;
    this.files.clear();
    this.profiles.clear();
  }

  get origin(): string {
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  settings(overrides: Partial<ZernioSettings> = {}): ZernioSettings {
    return {
      apiUrl: `${this.origin}/v2`,
      apiKey: API_KEY,
      profileId: FAKE_PROFILE.id,
      profileName: FAKE_PROFILE.name,
      webhookSecret: WEBHOOK_SECRET,
      callTimeoutMs: 2_000,
      uploadTimeoutMs: 10_000,
      ...overrides,
    };
  }

  connect(overrides: Partial<FakeAccount> = {}): FakeAccount {
    const account = {
      id: `account-${this.accounts.length + 1}`,
      platform: "instagram",
      displayName: "Example Hackathon",
      username: "examplehack",
      status: "connected",
      platformStatus: "active",
      isActive: true,
      needsReconnection: false,
      profile: FAKE_PROFILE,
      ...overrides,
    };
    this.accounts.push(account);
    return account;
  }

  /** `route` is the method and the path without ids, such as `GET /posts/:id`. */
  failNext(route: string, ...faults: Fault[]): void {
    this.faults.push(...faults.map((fault) => ({ route, fault })));
  }

  /** Something that happens while hackOS waits for the next answer of `route`. */
  meanwhile(route: string, run: () => Promise<unknown>): void {
    this.hooks.push({ route, run });
  }

  requests(route: string): Received[] {
    return this.received.filter((request) => routeOf(request) === route);
  }

  /** The network's result, which Zernio learns after accepting the post. */
  settle(key: string, status: string, error: { message: string; category: string } | null = null) {
    const post = this.posts.find((candidate) => candidate.externalId === key);
    if (!post) throw new Error(`No fake post for ${key}`);
    const platformPostUrl = status === "published" ? `https://social.example/${post.id}` : null;
    post.leg = { status, platformPostUrl, error };
  }

  /** A signed delivery, as Zernio would send it. */
  delivery(
    event: { type: string; object: Record<string, unknown>; test?: true },
    { secret = WEBHOOK_SECRET, sentAt = Date.now(), bodyId = "" } = {},
  ) {
    const id = randomUUID();
    const { type, object, test } = event;
    const createdAt = new Date(sentAt).toISOString();
    const rawBody = Buffer.from(
      JSON.stringify({ id: bodyId || id, type, apiVersion: 2, createdAt, data: { object }, test }),
    );
    const timestamp = String(Math.floor(sentAt / 1000));
    const key = secret.startsWith("whsec_") ? Buffer.from(secret.slice(6), "base64") : secret;
    const signature = createHmac("sha256", key)
      .update(`${id}.${timestamp}.${rawBody.toString("utf8")}`)
      .digest("base64");
    const headers = {
      "webhook-id": id,
      "webhook-timestamp": timestamp,
      "webhook-signature": `v1,${signature}`,
    };
    return { rawBody, headers };
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? "/", this.origin);
    const received: Received = {
      method: req.method ?? "",
      path: url.pathname.replace(/^\/v2/, ""),
      query: url.searchParams,
      headers: req.headers,
      body: await bytesOf(req),
    };
    this.received.push(received);
    const hook = this.hooks.findIndex(({ route }) => route === routeOf(received));
    if (hook !== -1) await this.hooks.splice(hook, 1)[0]?.run();
    const index = this.faults.findIndex(({ route }) => route === routeOf(received));
    const fault = index === -1 ? undefined : this.faults.splice(index, 1)[0]?.fault;
    if (fault === undefined) return send(res, this.answer(received));
    if (fault === "hang") return;
    if (fault === "publish_then_cut") this.answer(received);
    if (typeof fault === "object") return send(res, fault);
    if (fault === "cut_half_way") {
      res.writeHead(202, { "content-type": "application/json", "content-length": "500" });
      await new Promise((resolve) => res.write('{"id":"post-', resolve));
    }
    res.socket?.destroy();
  }

  private answer(request: Received): Answer {
    if (request.method === "PUT") return this.storeFile(request);
    if (request.headers.authorization !== `Bearer ${API_KEY}`) {
      return zernioError(401, "invalid_credentials");
    }
    switch (routeOf(request)) {
      case "GET /accounts":
        return page(this.accounts.map(presentAccount));
      case "GET /accounts/:id":
        return this.readAccount(lastPart(request.path));
      case "GET /accounts/:id/profile-lookups": {
        const found = this.profiles.get(request.query.get("url") ?? "");
        return found
          ? { status: 200, body: { platform: "linkedin", mentionFormat: "", ...found } }
          : zernioError(404, "linkedin_organization_not_found");
      }
      case "POST /posts":
        return this.createPost(request);
      case "GET /posts":
        return page(this.postsBy("externalId", request.query.get("externalId")));
      case "GET /posts/:id": {
        const [post] = this.postsBy("id", lastPart(request.path));
        return post ? { status: 200, body: post } : zernioError(404, "post_not_found");
      }
      case "POST /media/uploads":
        return this.startUpload(request);
      case "POST /media/uploads/:id/complete":
        return this.completeUpload(request.path.split("/")[3] ?? "");
      default:
        return zernioError(404, "endpoint_not_found");
    }
  }

  private postsBy(field: "id" | "externalId", value: string | null | undefined) {
    return this.posts.filter((post) => post[field] === value).map(presentPost);
  }

  private readAccount(id: string | undefined): Answer {
    const account = this.accounts.find((candidate) => candidate.id === id);
    if (!account) return zernioError(404, "account_not_found");
    return { status: 200, body: presentAccount(account) };
  }

  private createPost(request: Received): Answer {
    const key = String(request.headers["idempotency-key"]);
    const raw = request.body.toString("utf8");
    const same = this.posts.find((post) => post.externalId === key);
    if (same) {
      return same.body === raw
        ? { status: 202, body: presentPost(same) }
        : zernioError(422, "idempotency_key_reused");
    }
    const { externalId, platforms, content, mediaItems } = JSON.parse(raw);
    const accountId = platforms[0].accountId;
    const fingerprint = JSON.stringify([accountId, content, mediaItems]);
    if (this.posts.some((post) => fingerprintOf(post) === fingerprint)) {
      return zernioError(409, "duplicate_content");
    }
    const leg = { status: "pending", platformPostUrl: null, error: null };
    const post = { id: `post-${this.posts.length + 1}`, externalId, body: raw, accountId, leg };
    this.posts.push(post);
    return { status: 202, body: presentPost(post) };
  }

  private startUpload(request: Received): Answer {
    const { contentType, filename } = JSON.parse(request.body.toString("utf8"));
    const id = `upload-${this.requests("POST /media/uploads").length}`;
    const uploadUrl = `${this.origin}/storage/${id}?signature=fake`;
    const url = `https://media.example/${id}/${filename}`;
    return { status: 201, body: { id, uploadUrl, url, expiresIn: 3600, contentType } };
  }

  /** Like S3, it needs the length first. */
  private storeFile(request: Received): Answer {
    if (request.headers["content-length"] === undefined) return { status: 411 };
    this.files.set(lastPart(request.path) ?? "", request.body);
    return { status: 200 };
  }

  private completeUpload(id: string): Answer {
    if (!this.files.has(id)) return zernioError(404, "invalid_field_value");
    return { status: 200, body: { id, url: `https://media.example/${id}`, status: "completed" } };
  }
}

const lastPart = (path: string) => path.split("/").at(-1);

function routeOf({ method, path }: Received): string {
  const pattern = path
    .replace(/^\/accounts\/[^/]+\/profile-lookups$/, "/accounts/:id/profile-lookups")
    .replace(/^\/(accounts|posts)\/[^/]+$/, "/$1/:id")
    .replace(/^\/media\/uploads\/[^/]+\/complete$/, "/media/uploads/:id/complete")
    .replace(/^\/storage\/.+$/, "/storage/:id");
  return `${method} ${pattern}`;
}

function presentAccount({ profile, ...account }: FakeAccount) {
  return { ...account, profileId: profile?.id ?? "", profile };
}

function presentPost({ id, externalId, accountId, leg }: FakePost) {
  return { id, status: "publishing", externalId, platforms: [{ accountId, ...leg }] };
}

function fingerprintOf(post: FakePost): string {
  const { content, mediaItems } = JSON.parse(post.body);
  return JSON.stringify([post.accountId, content, mediaItems]);
}

function send(res: ServerResponse, { status, body, headers = {} }: Answer): void {
  const text = typeof body === "string" ? body : JSON.stringify(body ?? null);
  res.writeHead(status, { "content-type": "application/json", ...headers });
  res.end(body === undefined ? undefined : text);
}
