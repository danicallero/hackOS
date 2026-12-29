import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { type WebSocket, WebSocketServer } from "ws";
import { FAKE_TOKEN } from "./fake-discord.js";

/** A local stand-in for Discord's Gateway v10, written from its pages. */

interface Frame {
  op: number;
  d: unknown;
}

export interface FakeConnection {
  path: string;
  query: Record<string, string>;
  frames: Frame[];
  socket: WebSocket;
  closedWith: number | null;
}

export class FakeDiscordGateway {
  connections: FakeConnection[] = [];
  /** Of the calls that ask for the address. */
  asked: number[] = [];
  heartbeatMs = 60_000;
  greets = true;
  acknowledges = true;
  startsLeft = 1000;
  resetAfterMs = 0;
  /** Answers of the next calls that ask for the address. */
  refusals: { status: number; headers?: Record<string, string> }[] = [];
  /** Close codes of the next connections, once they identify or resume. */
  closeNext: number[] = [];
  private sessions = new Map<string, number>();
  private readonly sockets = new WebSocketServer({ noServer: true });
  private readonly server: Server = createServer((req, res) => {
    this.asked.push(Date.now());
    const refusal = this.refusals.shift();
    const isKnown = req.headers.authorization === `Bot ${FAKE_TOKEN}`;
    const status = refusal?.status ?? (isKnown ? 200 : 401);
    res.writeHead(status, { "content-type": "application/json", ...refusal?.headers });
    const limit = { total: 1000, remaining: this.startsLeft, reset_after: this.resetAfterMs };
    const answer = { url: this.address("/"), shards: 1, session_start_limit: limit };
    res.end(JSON.stringify(status === 200 ? answer : { message: "Refused", code: 0 }));
  });

  constructor() {
    this.server.on("upgrade", (req, stream, head) => {
      this.sockets.handleUpgrade(req, stream, head, (socket) => {
        const url = new URL(req.url ?? "", "http://fake");
        const query = Object.fromEntries(url.searchParams);
        this.accept({ path: url.pathname, query, frames: [], socket, closedWith: null });
      });
    });
  }

  start = (port = 0) =>
    new Promise<void>((resolve) => this.server.listen(port, "127.0.0.1", () => resolve()));

  stop = async () => {
    for (const { socket } of this.connections) socket.terminate();
    this.server.closeAllConnections();
    await new Promise((resolve) => this.server.close(resolve));
  };

  get url(): string {
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  get last(): FakeConnection {
    const connection = this.connections.at(-1);
    if (!connection) throw new Error("nobody connected");
    return connection;
  }

  sent = (op: number) =>
    this.connections.flatMap(({ frames }) => frames.filter((frame) => frame.op === op));

  say = (op: number, d: unknown = null, more: { s?: number; t?: string } = {}) =>
    this.last.socket.send(JSON.stringify({ op, d, s: null, t: null, ...more }));

  forgetAndReconnect = () => {
    this.sessions.clear();
    this.say(7);
  };

  private address = (path: string) => `${this.url.replace("http", "ws")}${path}`;

  private accept(connection: FakeConnection): void {
    this.connections.push(connection);
    const { socket } = connection;
    socket.on("close", (code) => {
      connection.closedWith = code;
    });
    socket.on("message", (data) => {
      const frame: Frame = JSON.parse(String(data));
      connection.frames.push(frame);
      if (frame.op === 1 && this.acknowledges) this.say(11);
      if (frame.op === 2 || frame.op === 6) this.begin(frame, socket);
    });
    if (this.greets) this.say(10, { heartbeat_interval: this.heartbeatMs });
  }

  private begin({ op, d }: Frame, socket: WebSocket): void {
    const sent = d as { token: string; session_id?: string; seq?: number };
    const code = sent.token === FAKE_TOKEN ? this.closeNext.shift() : 4004;
    if (code) {
      socket.close(code);
    } else if (op === 2) {
      const id = `session-${this.sessions.size + 1}`;
      this.sessions.set(id, 1);
      const ready = { session_id: id, resume_gateway_url: this.address("/resume") };
      this.say(0, ready, { s: 1, t: "READY" });
    } else if (this.sessions.has(sent.session_id ?? "")) {
      this.say(0, {}, { s: (sent.seq ?? 0) + 1, t: "RESUMED" });
    } else {
      this.say(9, false);
    }
  }
}
