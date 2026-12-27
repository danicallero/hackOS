import "./env.js";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { createUser, useTestApp } from "../helpers.js";
import { createChallenge, createRepoWithTeam } from "../queue/fixtures.js";
import { reason } from "./fixtures.js";
import { type Headers, ONE_PNG, renderState, renderWorld, work } from "./render-fixtures.js";

const getApp = useTestApp();
const world = renderWorld(getApp);
const { call, createPiece, producerWithPiece, ask, asked, read, server } = world;

const publishWinners = (isPublic: boolean) =>
  pool.query("UPDATE challenges SET winners_published_at = $1", [isPublic ? new Date(0) : null]);

const RESULT = { project: "Árbol Vivo", prize: "Mejor app", position: "1" };

/** A project that won and nobody has announced yet, with a piece about it. */
async function winner(fields: Record<string, string> = {}) {
  const context = await producerWithPiece();
  const challenge = await createChallenge({ title: "Mejor app: accesibilidad" });
  const { repoId, memberIds } = await createRepoWithTeam([await createUser(), await createUser()]);
  await pool.query("UPDATE repos SET name = 'Arbol vivo' WHERE id = $1", [repoId]);
  await pool.query("UPDATE challenges SET visibility = 'visible' WHERE id = $1", [challenge]);
  await pool.query(
    `UPDATE editions SET project_gallery_opens_at = now() - interval '1 hour',
            project_gallery_audience = 'public' WHERE is_current`,
  );
  await pool.query(
    "INSERT INTO challenge_winners (challenge_id, rank, repo_id, set_by) VALUES ($1, 1, $2, $3)",
    [challenge, repoId, context.producer],
  );
  const piece = await winnersPiece(context.headers, context.id, fields);
  return { ...context, memberIds, winners: piece };
}

const winnersPiece = (headers: Headers, campaignId: number, fields: Record<string, string>) =>
  createPiece(headers, campaignId, {
    name: "Ganador",
    template: "winners",
    content: { es: { fields: { ...RESULT, ...fields }, images: {} } },
  });

const hidden = (res: Awaited<ReturnType<typeof ask>>) =>
  res.json().error?.details?.problems?.map(({ name, reason: why }: never) => `${name} ${why}`);

describe("results that are not public yet (H60, #1420)", () => {
  it("makes and gives out a result before it is published, and says so to the render", async () => {
    const { headers, id, winners } = await winner();
    const [early] = await asked(headers, winners);
    await work();
    expect(server().jobs[0]?.request).toMatchObject({ notPublicYet: ["winners"] });
    expect(server().jobs[0]?.request).not.toHaveProperty("confirmedPublic");
    const { assetId } = await read(headers, `/${id}/renders/${early?.id}`);
    expect((await call(headers, "GET", `/${id}/assets/${assetId}/file`)).statusCode).toBe(200);

    await publishWinners(true);
    await asked(headers, winners, { ...ONE_PNG, formats: ["story"] });
    await work();
    expect(server().jobs[1]?.request).toMatchObject({ confirmedPublic: ["winners"] });
    expect(server().jobs[1]?.request).not.toHaveProperty("notPublicYet");
  });

  /** What whoever sends a file has to ask first. */
  async function factsOf(headers: Headers, campaignId: number, piece: string) {
    const [render] = await asked(headers, piece);
    await work();
    const { assetId } = await read(headers, `/${campaignId}/renders/${render?.id}`);
    const { unpublishedFactsOf } = await import("../../src/modules/campaigns/renders.js");
    return () => unpublishedFactsOf(pool, { id: assetId as number, origin: "generated" });
  }

  it("tells whoever sends the file while its result is hidden, now or again", async () => {
    const { headers, id, winners } = await winner();
    const facts = await factsOf(headers, id, winners);
    expect(await facts()).toEqual(["winners"]);
    await publishWinners(true);
    expect(await facts()).toEqual([]);
    await publishWinners(false);
    expect(await facts()).toEqual(["winners"]);
  });

  it.each([
    ["another prize", { prize: "Mejor juego" }, ["winners"]],
    ["another position", { position: "2" }, ["winners"]],
    ["a project that won nothing", { project: "Otro" }, ["winners"]],
    ["part of the title and no position", { prize: "MEJOR APP", position: "" }, []],
  ])("compares the published result with %s", async (_case, fields, expected) => {
    const { headers, id } = await winner();
    await publishWinners(true);
    const facts = await factsOf(headers, id, await winnersPiece(headers, id, fields));
    expect(await facts()).toEqual(expected);
  });

  it("does not give out a file that nobody can check any more", async () => {
    const { headers, id, piece } = await winner();
    const [render] = await asked(headers, piece);
    await work();
    const { assetId } = await read(headers, `/${id}/renders/${render?.id}`);
    await pool.query("UPDATE campaign_renders SET asset_id = NULL");
    expect((await call(headers, "GET", `/${id}/assets/${assetId}/file`)).statusCode).toBe(409);
  });
});

describe("names in a piece (H18, #1420)", () => {
  async function nameTeam(memberIds: number[]) {
    for (const [index, name] of ["Ana", "Brais"].entries()) {
      await pool.query(
        `WITH named AS (UPDATE users SET name = $2, surname = 'Pérez' WHERE id = $1 RETURNING id)
         INSERT INTO user_public_profiles (user_id, directory_visible, show_surname, consented_at)
         SELECT id, true, false, now() FROM named`,
        [memberIds[index], name],
      );
    }
    return memberIds;
  }

  it("only takes the names each person shows in the gallery", async () => {
    const { headers, id, memberIds } = await winner();
    const [ana, brais] = await nameTeam(memberIds);
    const tried = async (members: string) =>
      hidden(await ask(headers, await winnersPiece(headers, id, { members })));
    expect(await tried("ana y Brais")).toBeUndefined();
    expect(await tried("Ana Pérez")).toEqual(["members not_public"]);
    expect(await tried("Ana, Carla")).toEqual(["members not_public"]);
    await pool.query("UPDATE user_public_profiles SET show_surname = true WHERE user_id = $1", [
      ana,
    ]);
    expect(await tried("Ana Pérez, Brais")).toBeUndefined();
    const elsewhere = await winnersPiece(headers, id, { project: "Otro", members: "Ana" });
    expect(hidden(await ask(headers, elsewhere))).toEqual(["members not_public"]);
    await pool.query(
      "UPDATE user_public_profiles SET directory_visible = false WHERE user_id = $1",
      [brais],
    );
    expect(await tried("Ana y Brais")).toEqual(["members not_public"]);
  });

  it("stops giving the file out when someone hides their name", async () => {
    const { headers, id, memberIds } = await winner();
    await publishWinners(true);
    const [ana] = await nameTeam(memberIds);
    const [render] = await asked(headers, await winnersPiece(headers, id, { members: "Ana" }));
    await work();
    expect(server().jobs[0]?.request.confirmedPublic).toEqual(["winners", "member-names"]);
    const { assetId } = await read(headers, `/${id}/renders/${render?.id}`);
    const file = `/${id}/assets/${assetId}/file`;
    expect((await call(headers, "GET", file)).statusCode).toBe(200);
    await pool.query(
      "UPDATE user_public_profiles SET directory_visible = false WHERE user_id = $1",
      [ana],
    );
    const refused = await call(headers, "GET", file);
    expect(refused.statusCode).toBe(409);
    expect(reason(refused)).toBe("campaign_name_not_public");
  });

  it("puts a hidden result in a ZIP, and no file while one of them shows a hidden name", async () => {
    const { headers, id, piece, memberIds } = await winner();
    await nameTeam(memberIds);
    await asked(headers, piece);
    await asked(headers, await winnersPiece(headers, id, { members: "Ana" }));
    await work();
    const { items } = (await call(headers, "GET", `/${id}/assets?q=ganador`)).json();
    const all = (await call(headers, "GET", `/${id}/assets`)).json().items as { id: number }[];
    const zip = `/${id}/assets/files.zip?ids=${all.map((asset) => asset.id).join(",")}`;
    expect(all).toHaveLength(2);
    expect((await call(headers, "GET", zip)).statusCode).toBe(200);
    await pool.query("UPDATE user_public_profiles SET directory_visible = false");
    const refused = await call(headers, "GET", zip);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.details).toEqual({
      code: "campaign_name_not_public",
      assetIds: [items[0].id],
    });
  });

  it("does not draw a name that was hidden while the piece waited", async () => {
    const { headers, id, memberIds } = await winner();
    const [ana] = await nameTeam(memberIds);
    const [render] = await asked(headers, await winnersPiece(headers, id, { members: "Ana" }));
    await pool.query(
      "UPDATE user_public_profiles SET directory_visible = false WHERE user_id = $1",
      [ana],
    );
    await work();
    expect(server().jobs).toEqual([]);
    expect(await renderState(render?.id as number)).toMatchObject({
      ...{ status: "failed", error: "campaign_name_not_public", attempts: 0 },
    });
  });
});
