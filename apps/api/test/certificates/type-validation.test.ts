import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import {
  asUser,
  buildTestApp,
  createRole,
  createUserWithCapabilities,
  truncateAll,
} from "../helpers.js";
import { createChallenge } from "../queue/fixtures.js";

/** H27 */

let app: App;
let staff: number;

beforeEach(async () => {
  await truncateAll();
  app ??= await buildTestApp();
  staff = await createUserWithCapabilities([CAPABILITIES.PRESENCE_MANAGE]);
});

afterAll(async () => {
  await app?.close();
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});

const tr = (value: string) => ({ es: value, gl: value, en: value });
const definition = (patch: Record<string, unknown> = {}) => ({
  name: tr("Speaker"),
  title: tr("Speaker certificate"),
  body: tr("{recipient} gave {activity}."),
  enabled: true,
  attendancePolicy: false,
  selfService: false,
  audienceRoleIds: null,
  allowGuests: true,
  identityPolicy: "optional",
  requiresActivity: true,
  requiresEventEnd: false,
  demoRequirement: "none",
  demoChallengeId: null,
  exemptRoleIds: null,
  ...patch,
});

const create = (patch: Record<string, unknown> = {}) =>
  app.inject({
    method: "POST",
    url: "/api/certificates/types",
    headers: asUser(staff),
    payload: definition(patch),
  });

async function legacy(variant: string) {
  const { rows } = await pool.query(`SELECT * FROM certificate_types WHERE legacy_variant=$1`, [
    variant,
  ]);
  return rows[0] as { id: number; revision: number };
}

const update = (id: number, revision: number, patch: Record<string, unknown>) =>
  app.inject({
    method: "PUT",
    url: `/api/certificates/types/${id}`,
    headers: asUser(staff),
    payload: { revision, definition: definition(patch) },
  });

const message = (res: { json: () => { error?: { message?: string }; message?: string } }) => {
  const body = res.json();
  return body.error?.message ?? body.message;
};

describe("saving a certificate type", () => {
  it("refuses a review fixture as the required challenge and never offers it", async () => {
    const challengeId = await createChallenge();
    await pool.query(`UPDATE challenges SET is_test_account = true WHERE id = $1`, [challengeId]);
    const refused = await create({
      demoRequirement: "challenge",
      demoChallengeId: challengeId,
    });
    expect(refused.statusCode).toBe(400);
    const list = await app.inject({
      method: "GET",
      url: "/api/certificates/types",
      headers: asUser(staff),
    });
    expect(list.json().challenges).toEqual([]);
  });

  it("creates a custom type with revision 1 and bumps it on every update", async () => {
    const created = (await create()).json();
    expect(created.revision).toBe(1);
    const updated = await update(created.id, 1, { name: tr("Mentor") });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({ id: created.id, revision: 2 });
    const stale = await update(created.id, 1, { name: tr("Judge") });
    expect(stale.statusCode).toBe(409);
    expect((await update(999999, 1, {})).statusCode).toBe(404);
  });

  it("requires a body in every language for a custom type", async () => {
    const res = await create({ body: null });
    expect(res.statusCode).toBe(400);
    expect(message(res)).toBe("Custom certificates require text in every language");
  });

  it("keeps Accepted spot for everyone with event access", async () => {
    const spot = await legacy("accepted_spot");
    const restricted: Array<[string, unknown]> = [
      ["attendancePolicy", true],
      ["selfService", false],
      ["allowGuests", true],
      ["requiresEventEnd", true],
      ["demoRequirement", "any"],
      ["audienceRoleIds", [1]],
      ["exemptRoleIds", [1]],
      ["body", null],
    ];
    const allowed = {
      attendancePolicy: false,
      selfService: true,
      allowGuests: false,
      requiresActivity: false,
    };
    for (const [key, value] of restricted) {
      const res = await update(spot.id, spot.revision, { ...allowed, [key]: value });
      expect(res.statusCode, key).toBe(400);
      expect(message(res), key).toBe(
        "Accepted spot certificates are for everyone with event access",
      );
    }
    const ok = await update(spot.id, spot.revision, allowed);
    expect(ok.statusCode, ok.body).toBe(200);
  });

  it("refuses roles and challenges that no longer exist, naming which", async () => {
    const roleId = await createRole([], { name: "Speaker role" });
    const audience = await create({ audienceRoleIds: [roleId, 999999] });
    expect(audience.statusCode).toBe(400);
    expect(message(audience)).toBe("One of the recipient roles no longer exists");
    const exempt = await create({ exemptRoleIds: [roleId, 999999] });
    expect(exempt.statusCode).toBe(400);
    expect(message(exempt)).toBe("One of the exempt roles no longer exists");
    const challenge = await create({ demoRequirement: "challenge", demoChallengeId: 999999 });
    expect(challenge.statusCode).toBe(400);
    expect(message(challenge)).toBe("The required challenge no longer exists");
    const ok = await create({ audienceRoleIds: [roleId], exemptRoleIds: [roleId, roleId] });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json()).toMatchObject({ audienceRoleIds: [roleId], exemptRoleIds: [roleId, roleId] });
  });

  it("audits create and update with the before and after state", async () => {
    const created = (await create()).json();
    await update(created.id, 1, { enabled: false });
    const { rows } = await pool.query(
      `SELECT action, before, after FROM audit_log WHERE entity_type='certificate_type' AND entity_id=$1 ORDER BY id`,
      [String(created.id)],
    );
    expect(rows.map((r) => r.action)).toEqual([
      "certificate_type.create",
      "certificate_type.update",
    ]);
    expect(rows[1].before.enabled).toBe(true);
    expect(rows[1].after.enabled).toBe(false);
  });
});
