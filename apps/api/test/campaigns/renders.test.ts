import "./env.js";
import { CAMPAIGN_FORMAT_IDS } from "@hackos/shared/campaign-render";
import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import { CAMPAIGN_RENDER_MAX_PENDING, type CampaignRender } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { closeOld, scoped, setup } from "../edition-fixtures.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { emptySlot, fillBrand, fillFont, standInDrawing } from "./brand-fixtures.js";
import { campaignFiles, mp4 } from "./files.js";
import { auditRows, reason, whileCampaignIsLocked } from "./fixtures.js";
import {
  createProducer,
  notice,
  ONE_PNG,
  renderState,
  renderWorld,
  waitUntilRunning,
  work,
} from "./render-fixtures.js";
import { FILE, holds, line, resultOf, setRenderConfig, sha256 } from "./render-server.js";

const getApp = useTestApp();
const { uploaded } = campaignFiles(getApp);
const world = renderWorld(getApp);
const { call, createCampaign, createPiece, producerWithPiece, producerWithRender } = world;
const { ask, asked, read, server } = world;

const EVERYTHING = {
  languages: ["es", "gl", "en"],
  formats: CAMPAIGN_FORMAT_IDS,
  outputs: ["png", "mp4"],
};

const renderCount = async () =>
  (await pool.query("SELECT count(*)::int AS n FROM campaign_renders")).rows[0].n;

const ids = (renders: CampaignRender[]) => renders.map(({ id }) => id);

describe("asking for renders (H53, #1420)", () => {
  it("answers at once with one queued render per language, format and output", async () => {
    const { producer, headers, id, piece } = await producerWithPiece();
    await pool.query("UPDATE users SET name = 'Noa', surname = 'Example' WHERE id = $1", [
      producer,
    ]);
    const body = { languages: ["gl", "es", "gl"], formats: ["story"], outputs: ["mp4", "png"] };
    const items = await asked(headers, piece, body);
    expect(items.map(({ language, output }) => `${language} ${output}`)).toEqual([
      "gl mp4",
      "gl png",
      "es mp4",
      "es png",
    ]);
    expect(items[0]).toEqual({
      id: expect.any(Number),
      campaignId: id,
      pieceId: expect.any(Number),
      version: 1,
      template: { id: "notice", version: CAMPAIGN_TEMPLATES.notice.version },
      ...{ language: "gl", format: "story", output: "mp4" },
      ...{ status: "queued", progress: 0, error: null, assetId: null },
      author: { name: "Noa", surname: "Example" },
      createdAt: expect.any(String),
      ...{ startedAt: null, finishedAt: null },
    });
    expect(server().jobs).toEqual([]);
    expect(await auditRows(items[0]?.id as number, "campaign_render")).toMatchObject([
      { actor_id: producer, action: "requested", after: { campaignId: id, language: "gl" } },
    ]);
  });

  it("reads one render, and pages and filters the list", async () => {
    const { headers, id, piece, renderId, path } = await producerWithRender();
    const other = await createPiece(headers, id, { name: "Otra" });
    const [second] = await asked(headers, other);
    await call(headers, "POST", `${path}/cancel`);
    const list = async (query: string) =>
      (await call(headers, "GET", `/${id}/renders${query}`)).json();
    const all = await list("");
    expect(ids(all.items)).toEqual([second?.id, renderId]);
    expect(all.items[1]).toEqual(await read(headers, path));
    expect(await list("?limit=1&offset=1")).toEqual({ items: [all.items[1]], total: 2 });
    expect(await list("?status=canceled")).toEqual({ items: [all.items[1]], total: 1 });
    const pieceId = piece.split("/").at(-1);
    expect(await list(`?pieceId=${pieceId}`)).toEqual({ items: [all.items[1]], total: 1 });
  });

  it("gives the same render while it is pending, also to someone else", async () => {
    const { headers, piece, renderId } = await producerWithRender();
    const again = await asked(asUser(await createProducer()), piece, {
      ...ONE_PNG,
      outputs: ["png", "mp4"],
    });
    expect(again).toHaveLength(2);
    expect(again[0]?.id).toBe(renderId);
    expect(ids(await asked(headers, piece))).toEqual([renderId]);
    expect(await renderCount()).toBe(2);
  });

  it("creates one render when two people ask at the same time", async () => {
    const { headers, id, piece } = await producerWithPiece();
    const other = asUser(await createProducer());
    const [first, second] = await whileCampaignIsLocked(id, 2, () =>
      Promise.all([asked(headers, piece), asked(other, piece)]),
    );
    expect(ids(first)).toEqual(ids(second));
    expect(await renderCount()).toBe(1);
  });

  it("gives back a file that is already made, and makes another once it is archived", async () => {
    const { headers, id, piece, renderId, path } = await producerWithRender();
    await work();
    const [same] = await asked(headers, piece);
    expect(same).toMatchObject({ id: renderId, status: "succeeded" });
    const { assetId } = await read(headers, path);
    await call(headers, "POST", `/${id}/assets/${assetId}/archive`);
    const [next] = await asked(headers, piece);
    expect(next).toMatchObject({ status: "queued", assetId: null });
    expect(next?.id).not.toBe(renderId);
  });

  it("makes another file for another version of the piece", async () => {
    const { headers, piece, renderId } = await producerWithRender();
    const saved = await call(headers, "POST", `${piece}/versions`, {
      ...{ basedOn: 1, templateVersion: CAMPAIGN_TEMPLATES.notice.version },
      content: { es: notice("Otra aula") },
    });
    expect(saved.statusCode).toBe(201);
    const [next] = await asked(headers, piece, ONE_PNG, 2);
    expect(next?.id).not.toBe(renderId);
    await work();
    expect(world.headlines()).toEqual(["Cambio de aula", "Otra aula"]);
  });

  it("makes a file again once the brand it was drawn with changes (#2138)", async () => {
    const { headers, piece, renderId } = await producerWithRender();
    const drawing = standInDrawing("characters.emilia");
    server().next((res, job) => {
      const assets = [{ source: "brand:characters.emilia", sha256: sha256(drawing) }];
      res.write(line({ type: "rendered", result: resultOf(job, { assets }) }));
      res.end(FILE);
    });
    await work();
    const [same] = await asked(headers, piece);
    expect(same?.id).toBe(renderId);
    await pool.query("UPDATE edition_brand_files SET sha256 = $1 WHERE slot = $2", [
      ...["0".repeat(64), "characters.emilia"],
    ]);
    const [again] = await asked(headers, piece);
    expect(again?.id).not.toBe(renderId);
  });

  it("makes a file again once the edition changes its colors (#2138)", async () => {
    const { headers, piece, renderId } = await producerWithRender();
    await work();
    await pool.query("INSERT INTO edition_brand_colors (color, value) VALUES ('sky', '#bfe3d0')");
    server().next((res, job) => {
      res.write(line({ type: "rendered", result: resultOf(job, { colors: job.colors }) }));
      res.end(FILE);
    });
    const [again] = await asked(headers, piece);
    expect(again?.id).not.toBe(renderId);
    await work();
    const [same] = await asked(headers, piece);
    expect(same?.id).toBe(again?.id);
  });

  it("makes a file again once the edition changes its typefaces, and sends them (#2138)", async () => {
    const { headers, piece, renderId } = await producerWithRender();
    await work();
    await fillFont("fonts.title");
    server().next((res, job) => {
      const fonts = {
        "fonts.title": sha256(Buffer.from(job.brand["fonts.title"] ?? "", "base64")),
      };
      res.write(line({ type: "rendered", result: resultOf(job, { fonts }) }));
      res.end(FILE);
    });
    const [again] = await asked(headers, piece);
    expect(again?.id).not.toBe(renderId);
    await work();
    const [same] = await asked(headers, piece);
    expect(same?.id).toBe(again?.id);
    await emptySlot("fonts.title");
    const [last] = await asked(headers, piece);
    expect(last?.id).not.toBe(again?.id);
  });

  it("queues nothing when the brand lacks a file of any format it is asked in (#2138)", async () => {
    const { headers, piece } = await producerWithPiece({
      template: "places-left",
      content: { es: { fields: { count: "80" }, images: {} } },
    });
    await emptySlot("characters.emilia");
    await emptySlot("logos.horizontal-cream");
    const res = await ask(headers, piece, ONE_PNG);
    expect(res.statusCode).toBe(409);
    expect(res.json().error.details).toEqual({
      code: "campaign_brand_missing",
      slots: ["logos.horizontal-cream", "characters.emilia"],
    });
    expect(await renderCount()).toBe(0);
  });

  it("tells every problem by language and name before it queues anything", async () => {
    const { headers, id } = await producerWithPiece();
    const other = await createCampaign(headers, "Another");
    const foreign = await uploaded(headers, other.id);
    const clip = await uploaded(headers, id, {
      ...{ bytes: mp4(), fileName: "clip.mp4", type: "video/mp4" },
    });
    const sponsor = (logo: number) => ({
      fields: { headline: "Gracias", sponsor: "Acme" },
      images: { logo },
    });
    const piece = await createPiece(headers, id, {
      template: "sponsor",
      content: {
        es: {
          fields: { headline: "x".repeat(41), color: "red", logoSurface: "blue" },
          images: { photo: 2147483647 },
        },
        gl: sponsor(foreign.id),
        en: sponsor(clip.id),
      },
    });
    const res = await ask(headers, piece, { ...ONE_PNG, languages: ["es", "gl", "en"] });
    expect(res.statusCode).toBe(400);
    expect(reason(res)).toBe("campaign_render_invalid");
    expect(res.json().error.details.problems).toEqual([
      { language: "es", part: "field", name: "color", reason: "unknown" },
      { language: "es", part: "field", name: "sponsor", reason: "missing" },
      { language: "es", part: "field", name: "headline", reason: "too_long", max: 40 },
      {
        ...{ language: "es", part: "field", name: "logoSurface", reason: "not_allowed" },
        allowed: ["light", "dark"],
      },
      { language: "es", part: "image", name: "photo", reason: "unknown" },
      { language: "es", part: "image", name: "logo", reason: "missing" },
      { language: "es", part: "image", name: "photo", reason: "not_found" },
      { language: "gl", part: "image", name: "logo", reason: "not_found" },
      { language: "en", part: "image", name: "logo", reason: "not_image" },
    ]);
    expect(await renderCount()).toBe(0);
  });

  it("refuses a count that is not a number before it is queued", async () => {
    const { headers, id } = await producerWithPiece();
    const piece = await createPiece(headers, id, {
      template: "places-left",
      content: { es: { fields: { count: "ochenta" }, images: {} } },
    });
    const res = await ask(headers, piece, ONE_PNG);
    expect(res.statusCode).toBe(400);
    expect(res.json().error.details.problems).toEqual([
      { language: "es", part: "field", name: "count", reason: "not_number", max: 9999 },
    ]);
    expect(await renderCount()).toBe(0);
  });

  it("does not draw a language that was not written, nor a rendered or huge image", async () => {
    const { headers, id, piece } = await producerWithPiece();
    const missing = await ask(headers, piece, { ...ONE_PNG, languages: ["es", "en"] });
    expect(missing.json().error.details.problems).toEqual([
      { language: "en", part: "language", name: null, reason: "missing" },
    ]);
    const image = await uploaded(headers, id);
    const sponsor = await createPiece(headers, id, {
      template: "sponsor",
      content: {
        es: { fields: { headline: "Gracias", sponsor: "Acme" }, images: { logo: image.id } },
      },
    });
    for (const [change, problem] of [
      ["origin = 'generated'", "not_uploaded"],
      ["origin = 'uploaded', width = 10000, height = 5001", "too_many_pixels"],
    ]) {
      await pool.query(`UPDATE campaign_assets SET ${change}`);
      const res = await ask(headers, sponsor);
      expect(res.json().error.details.problems).toEqual([
        { language: "es", part: "image", name: "logo", reason: problem },
      ]);
    }
    expect(await renderCount()).toBe(0);
  });

  it("does not draw a version with another template, or another version of it", async () => {
    const { headers, id } = await producerWithPiece();
    const older = await createPiece(headers, id, { template: "announcement", version: 1 });
    const changed = await ask(headers, older);
    expect(changed.statusCode).toBe(409);
    expect(changed.json().error.details).toMatchObject({
      code: "campaign_template_changed",
      currentVersion: CAMPAIGN_TEMPLATES.announcement.version,
    });
    const unknown = await ask(headers, await createPiece(headers, id, { template: "to-string" }));
    expect(unknown.statusCode).toBe(400);
    expect(reason(unknown)).toBe("campaign_template_unknown");
  });

  it("refuses an empty or unknown choice, and a version that does not exist", async () => {
    const { headers, piece } = await producerWithPiece();
    for (const wrong of [
      { ...ONE_PNG, languages: [] },
      { ...ONE_PNG, formats: ["poster"] },
      { ...ONE_PNG, outputs: ["gif"] },
      { ...ONE_PNG, confirmedPublic: ["winners"] },
    ]) {
      expect((await ask(headers, piece, wrong)).statusCode).toBe(400);
    }
    const missing = await ask(headers, piece, ONE_PNG, 2);
    expect(missing.statusCode).toBe(404);
    expect(reason(missing)).toBe("campaign_piece_version_not_found");
  });

  it("names the variables a deployment without a render worker is missing", async () => {
    const { headers, piece } = await producerWithPiece();
    for (const [url, secret, missing] of [
      [undefined, undefined, ["RENDER_WORKER_URL", "RENDER_SECRET"]],
      ["http://render:3003", undefined, ["RENDER_SECRET"]],
    ] as const) {
      setRenderConfig(url, secret);
      const res = await ask(headers, piece);
      expect(res.statusCode).toBe(503);
      expect(res.json().error.details).toMatchObject({
        ...{ code: "campaign_render_not_configured", missing },
      });
    }
    expect(await renderCount()).toBe(0);
  });

  it("lets a person have two whole pieces pending and refuses the next without adding any", async () => {
    const { headers, id, piece } = await producerWithPiece();
    const content = { es: notice(), gl: notice(), en: notice() };
    const [first, second] = [
      await createPiece(headers, id, { content }),
      await createPiece(headers, id, { content }),
    ];
    await asked(headers, first, EVERYTHING);
    await asked(headers, second, EVERYTHING);
    const res = await ask(headers, piece);
    expect(res.statusCode).toBe(409);
    expect(res.json().error.details).toMatchObject({
      code: "campaign_render_limit",
      limit: CAMPAIGN_RENDER_MAX_PENDING,
    });
    expect(await asked(headers, first)).toHaveLength(1);
    expect(await asked(asUser(await createProducer()), piece)).toHaveLength(1);
    expect(await renderCount()).toBe(CAMPAIGN_RENDER_MAX_PENDING + 1);
  });
});

describe("canceling a render (H53, #1420)", () => {
  it("takes a queued one out, once, whoever asked for it", async () => {
    const { headers, path, renderId } = await producerWithRender();
    const other = await createProducer();
    const first = await call(asUser(other), "POST", `${path}/cancel`);
    expect(first.json()).toMatchObject({ id: renderId, status: "canceled", error: null });
    expect((await call(headers, "POST", `${path}/cancel`)).json()).toEqual(first.json());
    expect(await auditRows(renderId, "campaign_render")).toMatchObject([
      { action: "requested" },
      { actor_id: other, action: "canceled", before: { status: "queued" } },
    ]);
    await work();
    expect(server().jobs).toEqual([]);
  });

  it("does not cancel what has finished", async () => {
    const { headers, path } = await producerWithRender();
    await work();
    const res = await call(headers, "POST", `${path}/cancel`);
    expect(res.statusCode).toBe(409);
    expect(reason(res)).toBe("campaign_render_finished");
    expect(await read(headers, path)).toMatchObject({ status: "succeeded" });
  });

  it.each([
    ["piece", "campaign_piece_archived"],
    ["campaign", "campaign_archived"],
  ])("cancels the queued and running renders of an archived %s", async (archived, error) => {
    const { headers, id, piece, renderId } = await producerWithRender();
    const [, video] = await asked(headers, piece, { ...ONE_PNG, outputs: ["png", "mp4"] });
    server().next(holds().answer);
    const working = work();
    await waitUntilRunning(renderId);
    const target = archived === "piece" ? piece : `/${id}`;
    expect((await call(headers, "POST", `${target}/archive`)).statusCode).toBe(200);
    await working;
    expect(server().cuts()).toBe(1);
    for (const canceled of [renderId, video?.id as number]) {
      expect(await renderState(canceled)).toMatchObject({ status: "canceled", error });
    }
    const res = await ask(headers, piece);
    expect(res.statusCode).toBe(409);
    expect(reason(res)).toBe(error);
  });
});

describe("renders out of reach (H53, H54, #1420)", () => {
  async function everyUse(headers: Record<string, string>, piece: string, path: string) {
    return [
      await ask(headers, piece),
      await call(headers, "GET", path.replace(/\/\d+$/, "")),
      await call(headers, "GET", path),
      await call(headers, "POST", `${path}/cancel`),
    ].map(({ statusCode }) => statusCode);
  }

  it("needs campaigns:render to ask and cancel, and campaigns:read to look", async () => {
    const { piece, path } = await producerWithRender();
    const uses = async (...capabilities: string[]) =>
      everyUse(asUser(await createUserWithCapabilities(capabilities)), piece, path);
    expect(await uses(CAPABILITIES.CAMPAIGNS_WRITE)).toEqual([403, 403, 403, 403]);
    expect(await uses(CAPABILITIES.CAMPAIGNS_READ)).toEqual([403, 200, 200, 403]);
    expect(await uses(CAPABILITIES.CAMPAIGNS_RENDER)).toEqual([202, 403, 403, 200]);
    expect(await everyUse({}, piece, path)).toEqual([401, 401, 401, 401]);
  });

  it("keeps review accounts and organizers out of each other's renders", async () => {
    const organizers = await producerWithRender();
    const reviewers = await producerWithRender();
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [reviewers.producer]);
    const hidden = [404, 404, 404, 404];
    expect(await everyUse(reviewers.headers, organizers.piece, organizers.path)).toEqual(hidden);
    expect(await everyUse(organizers.headers, reviewers.piece, reviewers.path)).toEqual(hidden);
    expect(await everyUse(reviewers.headers, reviewers.piece, reviewers.path)).toEqual([
      202, 200, 200, 200,
    ]);
  });

  it("does not find a render through another campaign or edition", async () => {
    const { headers, renderId, path } = await producerWithRender();
    const other = await createCampaign(headers, "Another");
    const res = await call(headers, "GET", `/${other.id}/renders/${renderId}`);
    expect(res.statusCode).toBe(404);
    expect(reason(res)).toBe("campaign_render_not_found");
    const { admin } = await setup();
    expect((await call(scoped(admin, "e2"), "GET", path)).statusCode).toBe(404);
  });

  it("cancels what a closed edition had pending and takes nothing else there", async () => {
    const { admin } = await setup();
    const old = scoped(admin, "old");
    await fillBrand("old");
    const { id } = await createCampaign(old);
    const piece = await createPiece(old, id);
    const [render] = await asked(old, piece);
    await closeOld();
    await work();
    expect(server().jobs).toEqual([]);
    expect(await read(old, `/${id}/renders/${render?.id}`)).toMatchObject({
      ...{ status: "canceled", error: "edition_closed" },
    });
    const res = await ask(old, piece);
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe("edition_closed");
  });

  it("forgets who asked while the account is being removed", async () => {
    const { withTransaction } = await import("../../src/db/pool.js");
    const { scrubRelationships } = await import("../../src/modules/account-removal/scrub.js");
    const { producer } = await producerWithRender();
    await withTransaction((client) => scrubRelationships(client, { id: producer } as never));
    const { rows } = await pool.query("SELECT created_by FROM campaign_renders");
    expect(rows).toEqual([{ created_by: null }]);
    await work();
    const { rows: files } = await pool.query("SELECT origin, created_by FROM campaign_assets");
    expect(files).toEqual([{ origin: "generated", created_by: null }]);
  });
});
