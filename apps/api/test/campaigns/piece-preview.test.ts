import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it, vi } from "vitest";
import { pool } from "../../src/db/pool.js";
import { errorsCaptured } from "../../src/runtime/logging.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { brandOf, emptySlot } from "./brand-fixtures.js";
import { campaignFiles } from "./files.js";
import { reason } from "./fixtures.js";
import { notice, renderWorld } from "./render-fixtures.js";
import { type Answer, RENDER_SECRET, refuses, setRenderConfig } from "./render-server.js";

const getApp = useTestApp();
const { uploaded } = campaignFiles(getApp);
const { call, createCampaign, createPiece, producerWithPiece, server } = renderWorld(getApp);

const PAGE = { html: "<!doctype html><p>A piece</p>", stillAtSeconds: 4 };
const draws: Answer = (res) =>
  res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(PAGE));

const preview = (headers: Record<string, string>, piece: string, changes: object = {}) =>
  call(headers, "POST", `${piece}/preview`, {
    ...{ language: "es", format: "story", variant: notice("Sin guardar") },
    ...changes,
  });

describe("previewing a piece (H53, #1420)", () => {
  it("draws the words that came, without saving, queuing or auditing anything", async () => {
    const { headers, piece } = await producerWithPiece();
    const { rows: before } = await pool.query("SELECT count(*) FROM audit_log");
    server().next(draws);
    const res = await preview(headers, piece);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual(PAGE);
    expect(server().jobs).toEqual([
      {
        request: {
          ...{ template: "notice", format: "story", locale: "es", output: "png" },
          fields: { headline: "Sin guardar", level: "info" },
        },
        images: {},
        colors: {},
        brand: await brandOf("notice", { format: "story", fields: { level: "info" }, images: [] }),
      },
    ]);
    expect((await call(headers, "GET", piece)).json().latestVersion).toBe(1);
    const { rows: renders } = await pool.query("SELECT id FROM campaign_renders");
    expect(renders).toEqual([]);
    expect((await pool.query("SELECT count(*) FROM audit_log")).rows).toEqual(before);
  });

  it("sends the campaign's own images and says which ones it cannot use", async () => {
    const { headers, id } = await producerWithPiece();
    const piece = await createPiece(headers, id, { template: "sponsor" });
    const logo = await uploaded(headers, id);
    const { id: otherId } = await createCampaign(headers);
    const foreign = await uploaded(headers, otherId);
    const variant = (asset: number) => ({
      fields: { headline: "Gracias", sponsor: "Acme" },
      images: { logo: asset },
    });
    server().next(draws);
    expect((await preview(headers, piece, { variant: variant(logo.id) })).statusCode).toBe(200);
    expect(server().jobs[0]?.images.logo).toMatch(/^[A-Za-z0-9+/]+=*$/);

    const refused = await preview(headers, piece, { variant: variant(foreign.id) });
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error.details).toMatchObject({
      code: "campaign_render_invalid",
      problems: [{ language: "es", part: "image", name: "logo", reason: "not_found" }],
    });
    expect(server().jobs).toHaveLength(1);
  });

  it("names the files the brand lacks, and nothing takes their place (#2138)", async () => {
    const { headers, id, piece } = await producerWithPiece();
    await emptySlot("logos/hackudc-2027-horizontal-cream.svg");
    const refused = await preview(headers, piece);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.details).toEqual({
      code: "campaign_brand_missing",
      slots: ["logos.horizontal-cream"],
    });
    server().next(draws);
    const beach = await createPiece(headers, id, { template: "information" });
    const fields = { headline: "Qué traer", item1: "Portátil", item2: "Saco" };
    const drawn = await preview(headers, beach, {
      variant: { fields: { ...fields, illustration: "crab" }, images: {} },
    });
    expect(drawn.statusCode, drawn.body).toBe(200);
    expect(Object.keys(server().jobs[0]?.brand ?? {})).toContain("logos.horizontal-navy");
  });

  it("draws an example of what is missing, and shows a result that only its author has written", async () => {
    const { headers, id } = await producerWithPiece();
    server().next(draws);
    const empty = await preview(headers, `/${id}/pieces/1`, {
      variant: { fields: { headline: " ", level: "info" }, images: {} },
    });
    expect(empty.statusCode, empty.body).toBe(200);
    expect(server().jobs[0]?.request.fields).toEqual({
      ...{ headline: "El taller cambia de aula", level: "info" },
    });
    const welcome = await createPiece(headers, id, { template: "sponsor" });
    server().next(draws);
    expect(
      (await preview(headers, welcome, { variant: { fields: {}, images: {} } })).statusCode,
    ).toBe(200);
    expect(Object.keys(server().jobs[1]?.images ?? {})).toEqual(["logo"]);
    const piece = await createPiece(headers, id, { template: "winners" });
    server().next(draws);
    const fields = { prize: "Best project", project: "Nobody knows yet" };
    const res = await preview(headers, piece, { variant: { fields, images: {} } });
    expect(res.statusCode, res.body).toBe(200);
    expect(server().jobs[2]?.request.confirmedPublic).toEqual(["winners"]);
  });

  it("answers why while the render worker cannot", async () => {
    const { headers, piece } = await producerWithPiece();
    server().next(refuses(503, "stopping"), refuses(422, "invalid_request"));
    for (const code of ["campaign_render_unavailable", "campaign_render_refused"]) {
      const res = await preview(headers, piece);
      expect([res.statusCode, reason(res)]).toEqual([503, code]);
    }
    setRenderConfig();
    const res = await preview(headers, piece);
    expect([res.statusCode, reason(res)]).toEqual([503, "campaign_render_not_configured"]);
  });

  it("leaves a trace when the render worker cannot be reached", async () => {
    const { headers, piece } = await producerWithPiece();
    const captured = async () =>
      (await errorsCaptured.get()).values.find(({ labels }) => labels.source === "worker")?.value;
    const before = (await captured()) ?? 0;
    setRenderConfig("http://127.0.0.1:1", RENDER_SECRET);
    const res = await preview(headers, piece);
    expect([res.statusCode, reason(res)]).toEqual([503, "campaign_render_unavailable"]);
    expect(await captured()).toBe(before + 1);
  });

  it("sends the piece only once its turn comes, while the render worker draws others", async () => {
    const { headers, piece } = await producerWithPiece();
    server().busyFor(2);
    server().next(draws);
    const res = await preview(headers, piece);
    expect(res.statusCode, res.body).toBe(200);
    expect(server().jobs).toHaveLength(1);
    expect(server().uninvited()).toBe(0);
  });

  it("stops the render worker when whoever asked leaves", async () => {
    const { headers, piece } = await producerWithPiece();
    server().next(() => {});
    const app = await getApp();
    const address = await app.listen({ port: 0, host: "127.0.0.1" });
    const controller = new AbortController();
    const asked = fetch(`${address}/api/campaigns${piece}/preview`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({ language: "es", format: "story", variant: notice("Sin guardar") }),
      signal: controller.signal,
    });
    const gone = expect(asked).rejects.toThrow();
    await vi.waitFor(() => expect(server().jobs).toHaveLength(1), 5000);
    controller.abort();
    await gone;
    await vi.waitFor(() => expect(server().cuts()).toBe(1), 5000);
  });

  it("is for whoever reads campaigns, up to 90 a minute", async () => {
    const { headers, piece } = await producerWithPiece();
    expect((await preview({}, piece)).statusCode).toBe(401);
    const outsider = asUser(await createUserWithCapabilities([CAPABILITIES.USERS_READ]));
    expect((await preview(outsider, piece)).statusCode).toBe(403);
    const reader = asUser(await createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_READ]));
    server().next(draws);
    expect((await preview(reader, piece)).statusCode).toBe(200);
    setRenderConfig();
    for (let sent = 0; sent < 90; sent += 10) {
      const some = await Promise.all(Array.from({ length: 10 }, () => preview(headers, piece)));
      expect(new Set(some.map(({ statusCode }) => statusCode))).toEqual(new Set([503]));
    }
    expect((await preview(headers, piece)).statusCode).toBe(429);
    expect((await preview(reader, piece)).statusCode).toBe(503);
  });
});
