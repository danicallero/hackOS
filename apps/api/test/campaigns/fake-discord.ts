import { generateKeyPairSync, sign } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { buffer } from "node:stream/consumers";

/** A local stand-in for Discord's API v10, written from its pages and from a real test server. */

export const FAKE_BOT = { id: "900000000000000001", username: "example-bot" };
export const FAKE_GUILD = { id: "100000000000000001", name: "Example Hackathon" };
export const FAKE_TOKEN = "fake.discord.token";
export const FAKE_SECRET = "fake-client-secret";
const BOT_ROLE = "200000000000000001";

export const PERMISSIONS = {
  administrator: 1n << 3n,
  mentionEveryone: 1n << 17n,
  view: 1n << 10n,
  send: 1n << 11n,
  attach: 1n << 15n,
  history: 1n << 16n,
  manageRoles: 1n << 28n,
  manageThreads: 1n << 34n,
};
const { view, send, attach, history } = PERMISSIONS;

export interface FakeChannel {
  id: string;
  type: number;
  name: string;
  position: number;
  parent_id: string | null;
  permission_overwrites: { id: string; allow: string; deny: string }[];
  flags?: number;
  available_tags?: { id: string; name: string; moderated: boolean }[];
}

interface FakeRole {
  id: string;
  name: string;
  permissions: string;
  position: number;
  mentionable: boolean;
  managed: boolean;
  color: number;
}

interface FakePerson {
  user: { id: string; username: string; global_name: string | null; bot?: boolean };
  nick: string | null;
}

const role = (id: string, name: string, changes: Partial<FakeRole> = {}): FakeRole => ({
  ...{ id, name, permissions: "0", position: 1, mentionable: false, managed: false },
  color: 0,
  ...changes,
});

interface FakeThread {
  id: string;
  name: string;
  parent_id: string;
  owner_id: string;
  applied_tags: string[];
  archivedAt: number | null;
  /** By a moderator: the bot can no longer change anything inside. */
  isLocked?: boolean;
}

interface FakeMessage {
  id: string;
  channelId: string;
  content: string;
  author: { id: string };
  nonce: string | null;
  attachments: { filename: string; description?: string; bytes: number; type: string }[];
  allowedMentions: unknown;
}

export interface DiscordRequest {
  route: string;
  headers: NodeJS.Dict<string | string[]>;
}

type Fault =
  | { status: number; body?: unknown; headers?: Record<string, string> }
  | "cut"
  /** The message is there and the answer is lost: the case that duplicates posts. */
  | "publish_then_cut";

interface Answer {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
}

const missingAccess: Answer = { status: 403, body: { message: "Missing Access", code: 50001 } };
const unknownMember: Answer = {
  status: 404,
  body: { message: "Unknown Member", code: 10007 },
};
const DISCORD_EPOCH = 1_420_070_400_000;

const keys = generateKeyPairSync("ed25519");

export class FakeDiscord {
  members = new Map<string, Set<string>>();
  interactionsUrl: string | null = null;
  redirects: string[] = [];
  /** What the bot wrote after a command, by the token of its answer. */
  answers: { token: string; isPrivate: boolean; text: string; color?: number }[] = [];
  /** Of the server, by name. */
  commands: string[] = [];
  /** What Discord hands to the page after somebody signs in, and whose account it is. */
  signedIn = new Map<string, { id: string; username: string }>();
  guilds = [FAKE_GUILD];
  channels: FakeChannel[] = [];
  messages: FakeMessage[] = [];
  threads: FakeThread[] = [];
  roles: FakeRole[] = [];
  people: FakePerson[] = [];
  received: DiscordRequest[] = [];
  botPermissions = 0n;
  private readonly tokens = new Map<string, { id: string; username: string }>();
  private faults: { route: string; fault: Fault }[] = [];
  private lastId = 0n;
  private readonly server: Server = createServer((req, res) => {
    const url = new URL(req.url ?? "", "http://fake");
    const route = `${req.method} ${url.pathname}`;
    this.received.push({ route, headers: req.headers });
    this.answer(route, url.searchParams, req)
      .then((answer) => {
        if (answer === "cut") return res.destroy();
        res.writeHead(answer.status, { "content-type": "application/json", ...answer.headers });
        return res.end(JSON.stringify(answer.body ?? {}));
      })
      .catch(() => res.destroy());
  });

  start = () => new Promise<void>((resolve) => this.server.listen(0, "127.0.0.1", () => resolve()));

  stop = async () => {
    this.server.closeAllConnections();
    await new Promise((resolve) => this.server.close(resolve));
  };

  get url(): string {
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  reset(): void {
    Object.assign(this, { guilds: [FAKE_GUILD], channels: [], messages: [], threads: [] });
    Object.assign(this, { roles: [], people: [], members: new Map(), interactionsUrl: null });
    Object.assign(this, { redirects: [], answers: [], commands: [], signedIn: new Map() });
    this.received = [];
    this.faults = [];
    this.botPermissions = view | send | attach | history;
  }

  addChannel(changes: Partial<FakeChannel> = {}): FakeChannel {
    const position = this.channels.length;
    const channel = {
      ...{ id: `30000000000000000${position}`, type: 0, name: `channel-${position}`, position },
      ...{ parent_id: null, permission_overwrites: [] },
      ...changes,
    };
    this.channels.push(channel);
    return channel;
  }

  addRole(id: string, name: string, changes: Partial<FakeRole> = {}): FakeRole {
    const added = role(id, name, changes);
    this.roles.push(added);
    return added;
  }

  addPerson(id: string, username: string, changes: Partial<FakePerson> = {}): FakePerson {
    const added = { user: { id, username, global_name: null }, nick: null, ...changes };
    this.people.push(added);
    return added;
  }

  rolesOf = (userId: string) => [...(this.members.get(userId) ?? [])];

  /** As Discord signs what it sends to the application. */
  sign = (timestamp: string, body: string) =>
    sign(null, Buffer.from(timestamp + body), keys.privateKey).toString("hex");

  failNext(route: string, fault: Fault): void {
    this.faults.push({ route, fault });
  }

  /** Discord's ids grow with time. */
  write(message: Omit<FakeMessage, "id">, at = Date.now()): FakeMessage {
    const byTime = BigInt(at - DISCORD_EPOCH) << 22n;
    this.lastId = byTime > this.lastId ? byTime : this.lastId + 1n;
    const written = { ...message, id: this.lastId.toString() };
    this.messages.push(written);
    return written;
  }

  /** Something else of the bot, or of a person, in the channel. */
  say(channelId: string, content: string, authorId = FAKE_BOT.id): FakeMessage {
    const nothing = { nonce: null, attachments: [], allowedMentions: null };
    return this.write({ channelId, content, author: { id: authorId }, ...nothing });
  }

  /** The first message of a thread has the thread's id, and is inside it. */
  openThread(channelId: string, name: string, changes: Partial<FakeThread> = {}): FakeThread {
    const message = this.say("", "");
    const thread = {
      ...{ id: message.id, name, parent_id: channelId, owner_id: FAKE_BOT.id },
      ...{ applied_tags: [], archivedAt: null, ...changes },
    };
    message.channelId = thread.id;
    this.threads.push(thread);
    return thread;
  }

  private listThreads(threads: readonly FakeThread[], limit = threads.length): Answer {
    const items = threads.slice(0, limit).map(({ archivedAt, ...thread }) => ({
      ...thread,
      thread_metadata: { archive_timestamp: new Date(archivedAt ?? 0).toISOString() },
    }));
    return { status: 200, body: { threads: items, has_more: threads.length > limit } };
  }

  private takeFault(route: string): Fault | undefined {
    const index = this.faults.findIndex((entry) => route.startsWith(entry.route));
    return index < 0 ? undefined : this.faults.splice(index, 1)[0]?.fault;
  }

  private async answer(
    route: string,
    query: URLSearchParams,
    req: import("node:http").IncomingMessage,
  ): Promise<Answer | "cut"> {
    if (route === "POST /oauth2/token") {
      const fault = this.takeFault(route);
      return !fault || fault === "publish_then_cut" ? this.exchange(req) : fault;
    }
    const bearer = req.headers.authorization?.split("Bearer ")[1];
    if (bearer) return { status: 200, body: this.tokens.get(bearer) };
    if (req.headers.authorization !== `Bot ${FAKE_TOKEN}`) {
      return { status: 401, body: { message: "401: Unauthorized", code: 0 } };
    }
    const fault = this.takeFault(route);
    if (fault === "cut") return "cut";
    if (fault && fault !== "publish_then_cut") return fault;
    if (/^(PATCH|POST) \/webhooks\//.test(route)) {
      const { embeds } = JSON.parse(String(await buffer(req)));
      const [, , , token = ""] = route.split("/");
      const isPrivate = route.startsWith("PATCH");
      this.answers.push({
        ...{ token, isPrivate, text: embeds[0].description, color: embeds[0].color },
      });
      return { status: 200, body: {} };
    }
    if (route.startsWith("POST ")) {
      const [, , channelId = "", what] = route.split("/");
      const answer = await this.create(channelId, what === "threads", req);
      return fault ? "cut" : answer;
    }
    if (route.startsWith("PATCH ")) {
      const sent = JSON.parse(String(await buffer(req)));
      if (route === "PATCH /applications/@me") {
        this.interactionsUrl = sent.interactions_endpoint_url;
        return { status: 200, body: {} };
      }
      const answer = this.edit(route, sent);
      return fault ? "cut" : answer;
    }
    if (route.startsWith("PUT /applications/")) {
      this.commands = JSON.parse((await buffer(req)).toString()).map(
        ({ name }: { name: string }) => name,
      );
      return { status: 200, body: [] };
    }
    if (/^(PUT|DELETE) /.test(route)) {
      const answer = this.change(route);
      return fault ? "cut" : answer;
    }
    return this.read(route, query);
  }

  /** A closed thread takes nothing until it is open again, and the title can come with that. */
  private edit(route: string, sent: Record<string, unknown>): Answer {
    const [, , channelId = "", what, messageId] = route.split("/");
    const thread = this.threads.find(({ id }) => id === channelId);
    if (thread?.isLocked) return missingAccess;
    if (!what) {
      if (!thread) return { status: 404, body: { message: "Unknown Channel", code: 10003 } };
      Object.assign(thread, { name: sent.name }, sent.archived === false && { archivedAt: null });
      return { status: 200, body: thread };
    }
    if (thread && thread.archivedAt !== null) {
      return { status: 400, body: { message: "Thread is archived", code: 50083 } };
    }
    const message = this.messages.find(
      ({ id, channelId: where }) => id === messageId && where === channelId,
    );
    if (!message) return { status: 404, body: { message: "Unknown Message", code: 10008 } };
    Object.assign(message, { content: sent.content, allowedMentions: sent.allowed_mentions });
    return { status: 200, body: message };
  }

  private change(route: string): Answer {
    const [method, , guildId = "", , userId = "", , roleId = ""] = route.split("/");
    if (!this.guilds.some(({ id }) => id === guildId)) return missingAccess;
    if (!this.people.some(({ user }) => user.id === userId)) return unknownMember;
    const had = this.members.get(userId) ?? new Set();
    if (method?.startsWith("PUT")) this.members.set(userId, had.add(roleId));
    else had.delete(roleId);
    return { status: 204 };
  }

  private async exchange(req: import("node:http").IncomingMessage): Promise<Answer> {
    const form = new URLSearchParams((await buffer(req)).toString());
    if (form.get("client_id") !== FAKE_BOT.id || form.get("client_secret") !== FAKE_SECRET) {
      return { status: 401, body: { error: "invalid_client" } };
    }
    const code = form.get("code") ?? "";
    const account = this.signedIn.get(code);
    const isKnown = this.redirects.includes(form.get("redirect_uri") ?? "");
    if (!account || !isKnown) return { status: 400, body: { error: "invalid_grant" } };
    this.signedIn.delete(code);
    const token = `token-of-${code}`;
    this.tokens.set(token, account);
    return { status: 200, body: { access_token: token } };
  }

  private read(route: string, query: URLSearchParams): Answer {
    if (route.endsWith(" /applications/@me")) {
      const verifyKey = keys.publicKey.export({ format: "der", type: "spki" }).subarray(-32);
      const body = {
        ...{ id: FAKE_BOT.id, verify_key: verifyKey.toString("hex") },
        ...{ redirect_uris: this.redirects, interactions_endpoint_url: this.interactionsUrl },
      };
      return { status: 200, body };
    }
    if (route === "GET /users/@me") return { status: 200, body: FAKE_BOT };
    if (route === "GET /users/@me/guilds") return { status: 200, body: this.guilds };
    const [, scope, id = "", what, messageId] = route.split("/");
    if (scope === "guilds") {
      if (!this.guilds.some((guild) => guild.id === id)) return missingAccess;
      const everyone = role(id, "@everyone", { position: 0 });
      const permissions = this.botPermissions.toString();
      const own = role(BOT_ROLE, FAKE_BOT.username, {
        ...{ permissions, managed: true, position: 50 },
      });
      const other = role("200000000000000009", "Admin", {
        permissions: PERMISSIONS.administrator.toString(),
      });
      if (what === "members" && messageId === "search") {
        const start = query.get("query") ?? "";
        const found = this.people.filter(({ user, nick }) =>
          [user.username, nick].some((name) => name?.toLowerCase().startsWith(start.toLowerCase())),
        );
        return { status: 200, body: found };
      }
      if (what === "members" && messageId !== FAKE_BOT.id) {
        const person = this.people.find(({ user }) => user.id === messageId);
        return person ? { status: 200, body: person } : unknownMember;
      }
      if (what === "threads") {
        return this.listThreads(this.threads.filter(({ archivedAt }) => archivedAt === null));
      }
      const answers: Record<string, unknown> = {
        channels: this.channels,
        roles: [everyone, own, other, ...this.roles],
        members: { roles: [BOT_ROLE] },
      };
      return { status: 200, body: answers[what ?? ""] };
    }
    if (what === "threads") {
      const closed = this.threads
        .filter(({ parent_id, archivedAt }) => parent_id === id && archivedAt !== null)
        .sort((left, right) => Number(right.archivedAt) - Number(left.archivedAt));
      return this.listThreads(closed, Number(query.get("limit")));
    }
    const inChannel = this.messages.filter(({ channelId }) => channelId === id);
    if (messageId) {
      const found = inChannel.find((message) => message.id === messageId);
      return found ? { status: 200, body: found } : { status: 404, body: { code: 10008 } };
    }
    const after = BigInt(query.get("after") ?? 0);
    const newer = inChannel.filter((message) => BigInt(message.id) > after);
    return { status: 200, body: newer.slice(0, Number(query.get("limit"))).reverse() };
  }

  private async create(
    channelId: string,
    isThread: boolean,
    req: import("node:http").IncomingMessage,
  ): Promise<Answer> {
    const headers = { "content-type": String(req.headers["content-type"]) };
    const form = await new Response(new Uint8Array(await buffer(req)), { headers }).formData();
    const sent = JSON.parse(String(form.get("payload_json")));
    const payload = isThread ? { ...sent.message, nonce: null } : sent;
    const known = isThread ? null : this.messages.find(({ nonce }) => nonce === payload.nonce);
    if (known) return { status: 200, body: known };
    const attachments = payload.attachments.map(
      ({ id, ...attachment }: { id: number; filename: string }) => {
        const file = form.get(`files[${id}]`) as File;
        return { ...attachment, bytes: file.size, type: file.type };
      },
    );
    const { content, nonce, allowed_mentions: allowedMentions } = payload;
    const author = { id: FAKE_BOT.id };
    const message = { content, nonce, attachments, allowedMentions, author };
    if (isThread) {
      const thread = this.openThread(channelId, sent.name, { applied_tags: sent.applied_tags });
      Object.assign(this.messages.at(-1) as FakeMessage, message);
      return { status: 201, body: thread };
    }
    return { status: 200, body: this.write({ channelId, ...message }) };
  }
}
