import "./env.js";
import { type AddressInfo, connect, createServer, type Server } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkoutGateHealth, pool } from "../../src/db/pool.js";
import { useTestApp } from "../helpers.js";
import { withAdmin } from "../test-database.js";

const getApp = useTestApp();
const ACCOUNT = {
  email: "ada@example.com",
  password: "correct-horse-9",
  name: "Ada",
  surname: "Lovelace",
  language: "es",
};
const direct = pool.options.connectionString as string;

let proxy: Server;
let resets = 0;
let attempts = 0;

/** The pool connects through this proxy, which resets the next `resets` connections. */
beforeEach(async () => {
  attempts = 0;
  resets = 0;
  const target = new URL(direct);
  proxy = createServer((socket) => {
    attempts++;
    socket.on("error", () => {});
    if (resets > 0) {
      resets--;
      socket.once("data", () => socket.resetAndDestroy());
      return;
    }
    const upstream = connect(Number(target.port || 5432), target.hostname);
    upstream.on("error", () => socket.destroy());
    socket.pipe(upstream).pipe(socket);
  });
  await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
  const proxied = new URL(direct);
  proxied.hostname = "127.0.0.1";
  proxied.port = String((proxy.address() as AddressInfo).port);
  pool.options.connectionString = proxied.toString();
});

afterEach(async () => {
  pool.options.connectionString = direct;
  resets = 0;
  await dropConnections();
  proxy.close();
});

async function dropConnections(): Promise<void> {
  await withAdmin((admin) =>
    admin.query("SELECT pg_terminate_backend(pid, 5000) FROM pg_stat_activity WHERE datname = $1", [
      new URL(direct).pathname.slice(1),
    ]),
  );
  await expect.poll(() => pool.totalCount).toBe(0);
}

async function resetNext(count: number): Promise<void> {
  await dropConnections();
  attempts = 0;
  resets = count;
}

async function signedInCookie(): Promise<string> {
  const app = await getApp();
  await app.inject({ method: "POST", url: "/api/auth/sign-up/email", payload: ACCOUNT });
  const login = await signIn();
  const cookie = [login.headers["set-cookie"]].flat().find((c) => c?.includes("session_token"));
  return String(cookie).split(";")[0] as string;
}

async function signIn() {
  const { email, password } = ACCOUNT;
  const app = await getApp();
  return app.inject({
    method: "POST",
    url: "/api/auth/sign-in/email",
    payload: { email, password },
  });
}

describe("Postgres connections that do not open", () => {
  it("opens another one when the network drops the first", async () => {
    await resetNext(2);
    expect((await pool.query("SELECT 1 AS ok")).rows).toEqual([{ ok: 1 }]);
    expect(attempts).toBe(3);
    expect(checkoutGateHealth()).toMatchObject({ active: 0 });
  });

  it("does not repeat a connection Postgres refused for another reason", async () => {
    await dropConnections();
    attempts = 0;
    const missing = new URL(pool.options.connectionString as string);
    missing.pathname = "/hackos_does_not_exist";
    pool.options.connectionString = missing.toString();
    await expect(pool.query("SELECT 1")).rejects.toMatchObject({ code: "3D000" });
    expect(attempts).toBe(1);
  });

  it("answers a signed-in read as usual after a dropped connection", async () => {
    const cookie = await signedInCookie();
    await resetNext(1);
    const app = await getApp();
    const me = await app.inject({ method: "GET", url: "/api/me", headers: { cookie } });
    expect(me.statusCode).toBe(200);
  });

  it("answers 503 with a retry hint, not 500, while Postgres stays unreachable", async () => {
    const cookie = await signedInCookie();
    const app = await getApp();
    await resetNext(Number.POSITIVE_INFINITY);
    const read = await app.inject({
      method: "GET",
      url: "/api/public/projects",
      headers: { cookie },
    });
    const login = await signIn();
    for (const response of [read, login]) {
      expect(response.statusCode).toBe(503);
      expect(response.headers["retry-after"]).toBe("2");
      expect(response.json().error.code).toBe("service_unavailable");
    }
    expect(checkoutGateHealth()).toMatchObject({ active: 0 });
  });
});
