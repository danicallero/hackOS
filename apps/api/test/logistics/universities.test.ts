import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import {
  asUser,
  createUser,
  createUserWithCapabilities,
  setUserUniversity,
  useTestApp,
} from "../helpers.js";

/** H12 */

const getApp = useTestApp();

describe("university directory", () => {
  it("requires a signed-in user to propose and attributes a successful proposal", async () => {
    const a = await getApp();
    expect(
      (
        await a.inject({
          method: "POST",
          url: "/api/public/universities/propose",
          payload: { name: "Anonymous University" },
        })
      ).statusCode,
    ).toBe(401);

    const proposer = await createUser();
    const proposed = await a.inject({
      method: "POST",
      url: "/api/public/universities/propose",
      headers: asUser(proposer),
      payload: { name: "Proposer University" },
    });
    expect(proposed.statusCode).toBe(201);
    expect(proposed.json().proposed_by).toBe(proposer);
  });

  it("saves a proposal with a capital first letter and a staff name as typed (H12)", async () => {
    const a = await getApp();
    const create = async (url: string, as: number, name: string) =>
      (await a.inject({ method: "POST", url, headers: asUser(as), payload: { name } })).json().name;
    const manager = await createUserWithCapabilities([CAPABILITIES.INTOLERANCES_MANAGE]);
    expect(
      await create("/api/public/universities/propose", await createUser(), "universidade de Vigo"),
    ).toBe("Universidade de Vigo");
    expect(await create("/api/universities", manager, "emlyon business school")).toBe(
      "emlyon business school",
    );
  });

  it("allows only one self-service suggestion per user", async () => {
    const a = await getApp();
    const proposer = await createUser();

    const first = await a.inject({
      method: "POST",
      url: "/api/public/universities/propose",
      headers: asUser(proposer),
      payload: { name: "Proposed University" },
    });
    expect(first.statusCode).toBe(201);

    const limited = await a.inject({
      method: "POST",
      url: "/api/public/universities/propose",
      headers: asUser(proposer),
      payload: { name: "Another Proposed University" },
    });
    expect(limited.statusCode).toBe(409);

    const otherProposer = await createUser();
    const unaffected = await a.inject({
      method: "POST",
      url: "/api/public/universities/propose",
      headers: asUser(otherProposer),
      payload: { name: "Another User University" },
    });
    expect(unaffected.statusCode).toBe(201);
  });

  it("returns one row for concurrent-equivalent proposals", async () => {
    const a = await getApp();
    const [firstProposer, secondProposer] = await Promise.all([createUser(), createUser()]);

    const [first, second] = await Promise.all([
      a.inject({
        method: "POST",
        url: "/api/public/universities/propose",
        headers: asUser(firstProposer),
        payload: { name: "Universidade   da Coruña" },
      }),
      a.inject({
        method: "POST",
        url: "/api/public/universities/propose",
        headers: asUser(secondProposer),
        payload: { name: " universidade da coruña " },
      }),
    ]);

    expect([first.statusCode, second.statusCode].sort()).toEqual([200, 201]);
    expect(first.json().id).toBe(second.json().id);
  });

  it("requires INTOLERANCES_MANAGE to create or rename", async () => {
    const a = await getApp();
    const pleb = await createUser();
    const create = await a.inject({
      method: "POST",
      url: "/api/universities",
      headers: asUser(pleb),
      payload: { name: "USC" },
    });
    expect(create.statusCode).toBe(403);
  });

  it("creates, renames, lists and deletes", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.INTOLERANCES_MANAGE]);

    const created = await a.inject({
      method: "POST",
      url: "/api/universities",
      headers: asUser(manager),
      payload: { name: "Universidade de Santiago" },
    });
    expect(created.statusCode).toBe(201);
    const id = created.json().id as number;

    const renamed = await a.inject({
      method: "PATCH",
      url: `/api/universities/${id}`,
      headers: asUser(manager),
      payload: { name: "Universidade de Santiago de Compostela" },
    });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json().name).toBe("Universidade de Santiago de Compostela");

    const list = await a.inject({ method: "GET", url: "/api/public/universities?q=Compostela" });
    expect(list.statusCode).toBe(200);
    expect(list.json().universities).toHaveLength(1);

    const del = await a.inject({
      method: "DELETE",
      url: `/api/universities/${id}`,
      headers: asUser(manager),
    });
    expect(del.statusCode).toBe(204);
  });

  it("returns a business conflict when deleting a university used in an application", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.INTOLERANCES_MANAGE]);
    const user = await createUser();
    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query("INSERT INTO universities (name) VALUES ($1) RETURNING id", [
      "Used University",
    ]);
    const id = rows[0].id;
    await setUserUniversity(user, id);
    const response = await a.inject({
      method: "DELETE",
      url: `/api/universities/${id}`,
      headers: asUser(manager),
    });
    expect(response.statusCode).toBe(409);
    expect(response.json().error.details).toMatchObject({
      reason: "university_in_use",
      code: "university_in_use",
    });
    expect(response.json().error.message).toContain("used in applications");
    expect((await pool.query("SELECT id FROM universities WHERE id = $1", [id])).rowCount).toBe(1);
  });

  it("accepts the administrator wildcard for university management", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    const res = await a.inject({
      method: "POST",
      url: "/api/universities",
      headers: asUser(admin),
      payload: { name: "Wildcard University" },
    });
    expect(res.statusCode).toBe(201);
  });

  it("rejects renaming to an existing name (unique) with 409", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.INTOLERANCES_MANAGE]);
    const headers = asUser(manager);

    await a.inject({
      method: "POST",
      url: "/api/universities",
      headers,
      payload: { name: "A Uni" },
    });
    const second = await a.inject({
      method: "POST",
      url: "/api/universities",
      headers,
      payload: { name: "B Uni" },
    });
    const secondId = second.json().id as number;

    const clash = await a.inject({
      method: "PATCH",
      url: `/api/universities/${secondId}`,
      headers,
      payload: { name: "A Uni" },
    });
    expect(clash.statusCode).toBe(409);
  });

  it("404s when renaming a missing university", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.INTOLERANCES_MANAGE]);
    const res = await a.inject({
      method: "PATCH",
      url: "/api/universities/999999",
      headers: asUser(manager),
      payload: { name: "Ghost Uni" },
    });
    expect(res.statusCode).toBe(404);
  });

  it("normalizes whitespace on rename, like creation does (H12)", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.INTOLERANCES_MANAGE]);
    const created = await a.inject({
      method: "POST",
      url: "/api/universities",
      headers: asUser(manager),
      payload: { name: "Rename Me" },
    });
    const renamed = await a.inject({
      method: "PATCH",
      url: `/api/universities/${created.json().id}`,
      headers: asUser(manager),
      payload: { name: "  Universidade   de  Vigo " },
    });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json().name).toBe("Universidade de Vigo");
  });
});
