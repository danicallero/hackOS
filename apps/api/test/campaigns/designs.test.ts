import "./env.js";
import { type CampaignDesign, emptyDesign } from "@hackos/shared/campaign-design";
import type {
  Campaign,
  CampaignPieceDetail,
  CampaignTemplatePiecePage,
} from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import {
  asUser,
  createUserWithCapabilities,
  expectIdempotentReplay,
  useTestApp,
} from "../helpers.js";
import { drawingOf, emptySlot } from "./brand-fixtures.js";
import { campaignFiles } from "./files.js";
import { reason } from "./fixtures.js";
import { createProducer, type Headers, renderWorld, work } from "./render-fixtures.js";
import type { Answer } from "./render-server.js";

const getApp = useTestApp();
const { uploaded } = campaignFiles(getApp);
const { call, createCampaign, ask, asked, server } = renderWorld(getApp);

const draws: Answer = (res) =>
  res
    .writeHead(200, { "content-type": "application/json" })
    .end(JSON.stringify({ html: "<!doctype html>", stillAtSeconds: 7 }));

const place = { opacity: 100, lock: "none", hidden: false } as const;
const box = { left: 80, top: 80, width: 400, height: 200 };
const design: CampaignDesign = {
  ...emptyDesign("square"),
  background: "night",
  layers: [
    { kind: "image", id: "image1", box, ...place, fit: "cover", radius: 0 },
    {
      kind: "brand",
      id: "brand1",
      box,
      ...place,
      art: "logos.horizontal-cream",
      tone: "dark",
      outline: false,
    },
    {
      ...{ kind: "text", id: "text1", box, ...place, font: "heading", weight: 700, size: 90 },
      ...{ align: "left", verticalAlign: "top", color: "light" },
    },
  ],
  placements: { story: { text1: { box: { ...box, top: 400 }, size: 120 } } },
};
const template = { id: "design", version: 1 };
const contentOf = (image: number, text = "Ola") => ({
  es: { fields: { text1: text }, images: { image1: image } },
});

async function designer() {
  const producer = await createProducer();
  const headers = asUser(producer);
  const { id } = await createCampaign(headers);
  const { id: image } = await uploaded(headers, id);
  const res = await call(headers, "POST", `/${id}/pieces`, {
    ...{ name: "Free design", template, content: contentOf(image), design },
  });
  expect(res.statusCode, res.body).toBe(201);
  const piece = res.json() as CampaignPieceDetail;
  return { producer, headers, id, image, piece, path: `/${id}/pieces/${piece.id}` };
}
const save = (headers: Headers, path: string, basedOn: number, body: object) =>
  call(headers, "POST", `${path}/versions`, { basedOn, templateVersion: 1, ...body });

describe("a piece laid out by hand (H53, H55, #1420)", () => {
  it("keeps its design with each version, and only makes one when something changes", async () => {
    const { headers, image, piece, path } = await designer();
    expect(piece.version.design).toEqual(design);
    const content = contentOf(image);
    const same = await save(headers, path, 1, { content, design });
    expect(same.statusCode).toBe(200);
    const night = { ...design, background: "sky" };
    const moved = await save(headers, path, 1, { content, design: night });
    expect(moved.statusCode).toBe(201);
    expect(moved.json().version).toMatchObject({ number: 2, design: night });
    const first = await call(headers, "GET", `${path}/versions/1`);
    expect(first.json().design).toEqual(design);
    await expect(
      pool.query("UPDATE campaign_piece_versions SET design = '{}' WHERE number = 1"),
    ).rejects.toThrow("immutable");
  });

  it("goes with its template and with no other", async () => {
    const { headers, id, image, path } = await designer();
    const content = contentOf(image);
    const without = await save(headers, path, 1, { content });
    expect([without.statusCode, reason(without)]).toEqual([400, "campaign_piece_design"]);
    const create = (body: object) =>
      call(headers, "POST", `/${id}/pieces`, { name: "Other", content, ...body });
    expect((await create({ template })).statusCode).toBe(400);
    const sample = { id: "sample", version: 1 };
    expect((await create({ template: sample, design })).statusCode).toBe(400);
    const { id: plain } = (await create({ template: sample })).json();
    const refused = await save(headers, `/${id}/pieces/${plain}`, 1, { content, design });
    expect(reason(refused)).toBe("campaign_piece_design");
  });

  it("refuses a design it could not draw", async () => {
    const { headers, image, path } = await designer();
    const [layer] = design.layers;
    const broken = { ...design, layers: [layer, layer], placements: {} };
    const res = await save(headers, path, 1, { content: contentOf(image), design: broken });
    expect(res.statusCode).toBe(400);
  });

  it("is previewed with what it has so far, and rendered once it has it all", async () => {
    const { headers, path } = await designer();
    const variant = { fields: {}, images: {} };
    server().next(draws);
    const body = { language: "es", format: "story", variant, design };
    const res = await call(headers, "POST", `${path}/preview`, body);
    expect(res.statusCode, res.body).toBe(200);
    expect(server().jobs[0]?.request.design).toEqual(design);
    expect(Object.keys(server().jobs[0]?.brand ?? {})).toEqual(["logos.horizontal-cream"]);
    const none = await call(headers, "POST", `${path}/preview`, { ...body, design: undefined });
    expect(reason(none)).toBe("campaign_piece_design");

    await save(headers, path, 1, { content: { es: variant }, design });
    const refused = await ask(headers, path, undefined, 2);
    expect(refused.json().error.details.problems).toEqual([
      { language: "es", part: "field", name: "text1", reason: "missing" },
      { language: "es", part: "image", name: "image1", reason: "missing" },
    ]);
  });

  it("sends its design and its drawings to the render worker", async () => {
    const { headers, path } = await designer();
    await asked(headers, path);
    await work();
    const [job] = server().jobs;
    expect(job?.request).toMatchObject({ template: "design", design, fields: { text1: "Ola" } });
    expect(Object.keys(job?.images ?? {})).toEqual(["image1"]);
    expect(Object.keys(job?.brand ?? {})).toEqual(["logos.horizontal-cream"]);
    await emptySlot("logos/hackudc-2027-horizontal-cream.svg");
    const story = { languages: ["es"], formats: ["story"], outputs: ["png"] };
    expect(reason(await ask(headers, path, story))).toBe("campaign_brand_missing");
  });
});

describe("starting a piece from another one (#1420)", () => {
  it("offers the ones in templates and copies the design with its images", async () => {
    const { headers, id, image, piece } = await designer();
    const list = async () =>
      (await call(headers, "GET", "/pieces")).json() as CampaignTemplatePiecePage;
    expect(await list()).toEqual({ items: [], total: 0 });
    const kept = await call(headers, "POST", `/${id}/copy`, { name: "Party", isTemplate: true });
    const { id: templateId } = kept.json() as Campaign;
    const { items, total } = await list();
    expect(total).toBe(1);
    expect(items[0]).toMatchObject({
      ...{ name: "Free design", templateId: "design" },
      campaign: { id: templateId, name: "Party" },
    });

    const other = await createCampaign(headers);
    const copyFrom = { campaignId: templateId, pieceId: items[0]?.id };
    const res = await call(headers, "POST", `/${other.id}/pieces`, { name: "Mine", copyFrom });
    expect(res.statusCode, res.body).toBe(201);
    const copy = res.json() as CampaignPieceDetail;
    expect(copy).toMatchObject({ name: "Mine", campaignId: other.id, latestVersion: 1 });
    expect(copy.version.design).toEqual(design);
    const copied = copy.version.content.es?.images.image1 as number;
    expect(copied).not.toBe(image);
    const file = await call(headers, "GET", `/${other.id}/assets/${copied}/file`);
    expect(file.statusCode).toBe(200);

    const beside = await call(headers, "POST", `/${id}/pieces`, {
      ...{ name: "Again", copyFrom: { campaignId: id, pieceId: piece.id } },
    });
    expect(beside.json().version.content.es.images.image1).toBe(image);
  });

  it("answers the same piece to a retry and 404 when there is none to copy", async () => {
    const { producer, headers, id, piece } = await designer();
    const copyFrom = { campaignId: id, pieceId: piece.id };
    await expectIdempotentReplay(
      await getApp(),
      producer,
      {
        ...{ method: "POST", url: `/api/campaigns/${id}/pieces`, key: "copy-a-piece" },
        payload: { name: "Again", copyFrom },
      },
      201,
      {
        ...{ entityType: "campaign_piece", action: "created" },
        entityId: ({ id: made }) => String(made),
      },
    );
    const none = { name: "None", copyFrom: { ...copyFrom, pieceId: 999999 } };
    expect((await call(headers, "POST", `/${id}/pieces`, none)).statusCode).toBe(404);
    const reader = asUser(await createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_READ]));
    const refused = await call(reader, "POST", `/${id}/pieces`, { name: "Copy", copyFrom });
    expect(refused.statusCode).toBe(403);
  });
});

describe("the drawings to lay out a piece with (#2138)", () => {
  it("are read by whoever reads campaigns, and nobody else", async () => {
    const { headers } = await designer();
    await emptySlot("characters/crab.png");
    const { files, colors } = (await call(headers, "GET", "/brand")).json();
    const slots = files.map(({ slot }: { slot: string }) => slot);
    expect(slots).toContain("characters.shrimp");
    expect(slots).not.toContain("characters.crab");
    expect(colors).toEqual({});
    const drawing = await call(headers, "GET", "/brand/characters.shrimp");
    expect(drawing.rawPayload.equals(await drawingOf("characters.shrimp"))).toBe(true);
    expect(drawing.headers).toMatchObject({
      "content-type": "image/png",
      "x-content-type-options": "nosniff",
      "content-security-policy": expect.stringMatching(/default-src 'none'.*sandbox/),
    });
    expect((await call(headers, "GET", "/brand/characters.crab")).statusCode).toBe(404);
    const nobody = asUser(await createUserWithCapabilities([]));
    expect((await call(nobody, "GET", "/brand")).statusCode).toBe(403);
    expect((await call(nobody, "GET", "/brand/characters.shrimp")).statusCode).toBe(403);
  });
});
