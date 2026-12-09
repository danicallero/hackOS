import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

/** H52/H53: organizers edit the onboarding steps; only flow changes bump the revision. */

const getApp = useTestApp();

const step = (overrides: Record<string, unknown> = {}) => ({
  enabled: true,
  required: false,
  kinds: ["participant"],
  reaskOnChange: false,
  ...overrides,
});

async function manager() {
  return createUserWithCapabilities([CAPABILITIES.EVENT_MANAGE]);
}

async function put(as: number, payload: Record<string, unknown>) {
  return (await getApp()).inject({
    method: "PUT",
    url: "/api/event/onboarding",
    headers: { ...asUser(as), "idempotency-key": crypto.randomUUID() },
    payload,
  });
}

describe("onboarding settings", () => {
  it("reads defaults before anything is saved and the saved settings afterwards", async () => {
    const app = await getApp();
    const id = await manager();
    const read = () =>
      app.inject({ method: "GET", url: "/api/event/onboarding", headers: asUser(id) });
    expect((await read()).json()).toMatchObject({ revision: 1, config: {} });
    expect((await put(id, { welcome: step() })).statusCode).toBe(200);
    expect((await read()).json().config.welcome).toMatchObject({ enabled: true });
  });

  it("answers 403 to someone without event management, for reads and writes", async () => {
    const app = await getApp();
    const outsider = await createUser();
    expect(
      (await app.inject({ method: "GET", url: "/api/event/onboarding", headers: asUser(outsider) }))
        .statusCode,
    ).toBe(403);
    expect((await put(outsider, { welcome: step() })).statusCode).toBe(403);
  });

  it("refuses a required step that is disabled and a step listing a kind twice", async () => {
    const id = await manager();
    expect((await put(id, { rsvp: step({ enabled: false, required: true }) })).statusCode).toBe(
      400,
    );
    expect((await put(id, { rsvp: step({ kinds: ["staff", "staff"] }) })).statusCode).toBe(400);
  });

  it("bumps the revision only when enabled, required or kinds change, and audits the fields", async () => {
    const id = await manager();
    const revision = async () =>
      (await pool.query(`SELECT onboarding_revision AS r FROM event_config WHERE id = 1`)).rows[0]
        .r;
    await put(id, { share: step() });
    const first = await revision();
    await put(id, { share: step({ reaskOnChange: true }) });
    expect(await revision()).toBe(first);
    await put(id, { share: step({ reaskOnChange: true, kinds: ["participant", "staff"] }) });
    expect(await revision()).toBe(first + 1);

    const { rows } = await pool.query(
      `SELECT changed_fields, before, after FROM audit_log
        WHERE action = 'onboarding.config_updated' ORDER BY id DESC LIMIT 1`,
    );
    expect(rows[0].changed_fields).toEqual(["share"]);
    expect(rows[0].after.revision).toBe(first + 1);
  });
});
