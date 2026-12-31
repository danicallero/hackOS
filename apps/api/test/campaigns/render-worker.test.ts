import "./env.js";
import { get } from "node:http";
import { S3Client } from "@aws-sdk/client-s3";
import type { CampaignRender } from "@hackos/shared/campaigns";
import { describe, expect, it, vi } from "vitest";
import { pool } from "../../src/db/pool.js";
import { renderFilesPrefix } from "../../src/lib/profile-files.js";
import { getObjectIfPresent, putObject } from "../../src/lib/storage.js";
import type { MadeFile } from "../../src/modules/campaigns/render-client.js";
import {
  RenderLost,
  type RenderTask,
  storeRender,
} from "../../src/modules/campaigns/render-files.js";
import {
  claimNextRender,
  type RenderLease,
  renewLease,
} from "../../src/modules/campaigns/render-state.js";
import { asUser, useTestApp } from "../helpers.js";
import { brandOf, emptySlot } from "./brand-fixtures.js";
import { campaignFiles, png, storedKeys } from "./files.js";
import { auditRows } from "./fixtures.js";
import {
  createProducer,
  makeDue,
  notice,
  ONE_PNG,
  renderState,
  renderWorld,
  shorten,
  waitUntilRunning,
  work,
} from "./render-fixtures.js";
import {
  type Answer,
  FILE,
  fakeRenderWorker,
  holds,
  line,
  RENDER_SECRET,
  refuses,
  resultOf,
  sends,
  setRenderConfig,
  sha256,
} from "./render-server.js";

const getApp = useTestApp();
const { uploaded } = campaignFiles(getApp);
const world = renderWorld(getApp);
const { call, createPiece, createCampaign, producerWithPiece, producerWithRender } = world;
const { asked, read, server } = world;

const progress = (percent: number) => line({ type: "progress", percent });

async function expectNoFiles(campaignId: number) {
  expect((await pool.query("SELECT 1 FROM campaign_assets")).rowCount).toBe(0);
  expect(await storedKeys(campaignId)).toEqual([]);
}

describe("rendering in the background (H53, #1420)", () => {
  it("stores the file as a generated one, with what it was made from", async () => {
    const { producer, headers, id, renderId, path } = await producerWithRender({ name: "Aviso/1" });
    await pool.query("INSERT INTO edition_brand_colors (color, value) VALUES ('sky', '#bfe3d0')");
    await work();
    const render = await read(headers, path);
    expect(render).toMatchObject({
      ...{ status: "succeeded", progress: 100, error: null },
      ...{ startedAt: expect.any(String), finishedAt: expect.any(String) },
    });
    const asset = `/${id}/assets/${render.assetId}`;
    expect((await call(headers, "GET", asset)).json()).toMatchObject({
      ...{ origin: "generated", kind: "image", mimeType: "image/png", width: 1080, height: 1080 },
      ...{ durationMs: null, sizeBytes: FILE.length, sha256: sha256(FILE) },
      fileName: "Aviso-1-v1-es-square.png",
    });
    const file = await call(headers, "GET", `${asset}/file`);
    expect(file.rawPayload).toEqual(FILE);

    expect(server().secrets).toEqual([`Bearer ${RENDER_SECRET}`]);
    expect(server().jobs).toEqual([
      {
        request: {
          ...{ template: "notice", format: "square", locale: "es", output: "png" },
          fields: { headline: "Cambio de aula", level: "info" },
        },
        images: {},
        colors: { sky: "#bfe3d0" },
        brand: brandOf("notice", { format: "square", fields: { level: "info" }, images: [] }),
      },
    ]);
    const { rows } = await pool.query("SELECT made_with, created_by FROM campaign_renders");
    expect(rows).toEqual([
      {
        created_by: producer,
        made_with: {
          brand: "kit",
          colors: {},
          fonts: {},
          assets: [{ source: "logo.svg", sha256: "0".repeat(64) }],
          engine: { name: "hyperframes", version: "1.2.3" },
        },
      },
    ]);
    expect(await auditRows(render.assetId as number, "campaign_asset")).toMatchObject([
      { actor_id: null, action: "generated" },
    ]);
    expect(await storedKeys(id)).toEqual([
      expect.stringMatching(new RegExp(`^campaigns/${id}/render-${renderId}/`)),
    ]);
  });

  it("gives up when the brand lost a file while the piece waited (#2138)", async () => {
    const { headers, path } = await producerWithRender();
    await emptySlot("logos.horizontal-navy");
    await work();
    expect(await read(headers, path)).toMatchObject({
      ...{ status: "failed", error: "campaign_brand_missing" },
    });
    expect(server().jobs).toEqual([]);
  });

  it("waits for a file of the brand that storage does not give (#2138)", async () => {
    const { renderId } = await producerWithRender();
    await pool.query(
      "UPDATE edition_brand_files SET storage_key = 'brand-stand-in/none' WHERE slot = $1",
      ["logos.horizontal-navy"],
    );
    await work();
    expect(await renderState(renderId)).toMatchObject({ status: "queued", attempts: 0 });
    expect(server().jobs).toEqual([]);
  });

  it("stores a video with its duration and the size of its format", async () => {
    const { headers, id, piece } = await producerWithPiece();
    const [render] = await asked(headers, piece, {
      ...{ languages: ["gl"], formats: ["x-landscape"], outputs: ["mp4"] },
    });
    await work();
    const { assetId } = await read(headers, `/${id}/renders/${render?.id}`);
    expect((await call(headers, "GET", `/${id}/assets/${assetId}`)).json()).toMatchObject({
      ...{ kind: "video", mimeType: "video/mp4", width: 1600, height: 900, durationMs: 6500 },
      fileName: "Aviso-v1-gl-x-landscape.mp4",
    });
  });

  it("stores a link preview with the size of each output", async () => {
    const { headers, id, piece } = await producerWithPiece();
    const renders = await asked(headers, piece, {
      ...{ languages: ["gl"], formats: ["link-preview"], outputs: ["png", "mp4"] },
    });
    await work();
    await work();
    const heights = await Promise.all(
      renders.map(async ({ id: renderId }) => {
        const { assetId } = await read(headers, `/${id}/renders/${renderId}`);
        const file = (await call(headers, "GET", `/${id}/assets/${assetId}`)).json();
        return [file.kind, file.width, file.height];
      }),
    );
    expect(heights.sort()).toEqual([
      ["image", 1200, 627],
      ["video", 1200, 628],
    ]);
  });

  it("sends the bytes of the piece's images", async () => {
    const { headers, id } = await producerWithPiece();
    const bytes = await png();
    const logo = await uploaded(headers, id, { bytes });
    const fields = { headline: "Gracias", sponsor: "Acme" };
    const piece = await createPiece(headers, id, {
      template: "sponsor",
      content: { es: { fields, images: { logo: logo.id } } },
    });
    const [render] = await asked(headers, piece);
    await work();
    expect(server().jobs[0]?.images).toEqual({ logo: bytes.toString("base64") });
    expect(await renderState(render?.id as number)).toMatchObject({ status: "succeeded" });
  });

  it("gives up when an image is no longer stored", async () => {
    const { headers, id } = await producerWithPiece();
    const logo = await uploaded(headers, id);
    const fields = { headline: "Gracias", sponsor: "Acme" };
    const piece = await createPiece(headers, id, {
      template: "sponsor",
      content: { es: { fields, images: { logo: logo.id } } },
    });
    const [render] = await asked(headers, piece);
    await pool.query("UPDATE campaign_assets SET storage_key = storage_key || '-gone'");
    await work();
    expect(await renderState(render?.id as number)).toMatchObject({
      ...{ status: "failed", error: "campaign_asset_not_found" },
    });
    expect(server().jobs).toEqual([]);
  });

  it("does nothing without a render worker configured", async () => {
    const { renderId } = await producerWithRender();
    setRenderConfig();
    await work();
    expect(await renderState(renderId)).toMatchObject({ status: "queued", attempts: 0 });
  });

  it("takes turns between people instead of finishing one long list first", async () => {
    const { headers, id } = await producerWithPiece();
    const other = asUser(await createProducer());
    for (const [who, headline] of [
      [headers, "A1"],
      [headers, "A2"],
      [headers, "A3"],
      [other, "B1"],
      [other, "B2"],
    ] as const) {
      await asked(who, await createPiece(headers, id, { content: { es: notice(headline) } }));
    }
    await work();
    expect(world.headlines()).toEqual(["A1", "B1", "A2", "B2", "A3"]);
  });

  it("never gives the same render to two workers", async () => {
    const { headers, piece } = await producerWithPiece();
    const items = await asked(headers, piece, {
      ...{ languages: ["es", "gl"], formats: ["square", "story"], outputs: ["png", "mp4"] },
    });
    await Promise.all([work(), work(), work()]);
    expect(server().jobs).toHaveLength(items.length);
    for (const { id } of items) expect(await renderState(id)).toMatchObject({ hasFile: true });
  });
});

const page =
  (status: number): Answer =>
  (res) =>
    res.writeHead(status, { "content-type": "text/html" }).end("<html></html>");

describe("when the render worker cannot (H53, #1420)", () => {
  it.each([
    ["is rendering something else", refuses(503, "busy", { "retry-after": "7" }), null, 7],
    [
      "is not ready",
      refuses(503, "not_ready", { "retry-after": "9999" }),
      "campaign_render_unavailable",
      300,
    ],
    ["knows another secret", refuses(401, "unauthorized"), "campaign_render_unavailable", 30],
    ["is stopping", refuses(503, "stopping"), "campaign_render_unavailable", 10],
    ["is at another path", refuses(404, "not_found"), "campaign_render_unavailable", 30],
    ["is behind a broken proxy", page(502), "campaign_render_unavailable", 30],
    ["is not what answers", page(200), "campaign_render_unavailable", 30],
    [
      "sends it somewhere else",
      ((res) => res.writeHead(302, { location: "/login" }).end()) as Answer,
      "campaign_render_unavailable",
      30,
    ],
    [
      "stops halfway",
      sends(progress(30), line({ type: "failed", code: "stopping", message: "" })),
      "campaign_render_unavailable",
      10,
    ],
  ])("waits without spending a try when it %s", async (_case, answer, error, wait) => {
    const { headers, piece, renderId } = await producerWithRender();
    await asked(headers, piece, { ...ONE_PNG, outputs: ["mp4"] });
    server().next(answer);
    await work();
    // It does not ask for the second one either.
    expect(server().jobs).toHaveLength(1);
    const state = await renderState(renderId);
    expect(state).toMatchObject({ status: "queued", attempts: 0, error, isLeased: false });
    expect(Math.abs(state.wait - wait)).toBeLessThanOrEqual(1);
    await makeDue();
    await work();
    expect(await renderState(renderId)).toMatchObject({ status: "succeeded", error: null });
  });

  it("waits without spending a try when nobody listens", async () => {
    const { renderId } = await producerWithRender();
    const gone = await fakeRenderWorker();
    const url = `http://127.0.0.1:${gone.port}`;
    await gone.close();
    setRenderConfig(url, RENDER_SECRET);
    await work();
    expect(await renderState(renderId)).toMatchObject({
      ...{ status: "queued", attempts: 0, error: "campaign_render_unavailable" },
    });
  });

  /** The storage fails for these operations until the test restores it. */
  function breakStorage(...operations: string[]) {
    const send = S3Client.prototype.send as (...args: unknown[]) => Promise<unknown>;
    return vi.spyOn(S3Client.prototype, "send").mockImplementation(function (
      this: S3Client,
      ...args: unknown[]
    ) {
      const { name } = (args[0] as object).constructor;
      if (operations.includes(name)) return Promise.reject(new Error("storage is down"));
      return send.apply(this, args);
    } as never);
  }

  it.each([
    ["an image cannot be read", "GetObjectCommand", 0],
    ["the file cannot be uploaded", "UploadPartCommand", 1],
    ["the file cannot be completed", "CompleteMultipartUploadCommand", 1],
  ])("waits without spending a try when %s", async (_case, operation, calls) => {
    const { headers, id } = await producerWithPiece();
    const logo = await uploaded(headers, id);
    const fields = { headline: "Gracias", sponsor: "Acme" };
    const piece = await createPiece(headers, id, {
      template: "sponsor",
      content: { es: { fields, images: { logo: logo.id } } },
    });
    const [render] = await asked(headers, piece, { ...ONE_PNG, outputs: ["png", "mp4"] });
    const renderId = render?.id as number;
    const storage = breakStorage(operation);
    for (let tick = 1; tick <= 4; tick += 1) {
      await work();
      expect(server().jobs).toHaveLength(calls * tick);
      expect(await renderState(renderId)).toMatchObject({
        ...{ status: "queued", attempts: 0, error: "campaign_render_unavailable" },
        ...{ isLeased: false, hasFile: false },
      });
      await pool.query("UPDATE campaign_renders SET next_attempt_at = now() WHERE id = $1", [
        renderId,
      ]);
    }
    storage.mockRestore();
    await work();
    expect(await renderState(renderId)).toMatchObject({ status: "succeeded", attempts: 0 });
  });

  it.each([
    ["the template refuses it", refuses(422, "invalid_request"), "campaign_render_refused"],
    ["it is too large", refuses(413, "too_large"), "campaign_render_refused"],
    [
      "it takes too long",
      sends(progress(30), line({ type: "failed", code: "timeout", message: "" })),
      "campaign_render_timeout",
    ],
  ])("does not try again when %s", async (_case, answer, error) => {
    const { id, renderId } = await producerWithRender();
    server().next(answer);
    await work();
    await makeDue();
    await work();
    expect(server().jobs).toHaveLength(1);
    expect(await renderState(renderId)).toMatchObject({ status: "failed", error, attempts: 0 });
    await expectNoFiles(id);
  });

  it("does not store what another version of the template drew", async () => {
    const { id, renderId } = await producerWithRender();
    server().next((res, job) => {
      const template = { id: "notice", version: 99 };
      res.write(line({ type: "rendered", result: resultOf(job, { template }) }));
    });
    await work();
    // Nobody reads the rest, so it hangs up.
    await expect.poll(() => server().cuts()).toBe(1);
    expect(await renderState(renderId)).toMatchObject({
      ...{ status: "failed", error: "campaign_template_changed" },
    });
    await expectNoFiles(id);
  });

  const cutFile =
    (changes: object, file: Buffer): Answer =>
    (res, job) =>
      sends(line({ type: "rendered", result: resultOf(job, changes) }), file)(res, job);

  it.each([
    ["it answers 500", refuses(500, "failed")],
    ["the render fails", sends(line({ type: "failed", code: "failed", message: "" }))],
    ["the answer ends early", sends(progress(30))],
    ["the answer is not its protocol", sends("<html>\n")],
    ["the result says something else", cutFile({ bytes: -1 }, FILE)],
    ["the file is cut", cutFile({}, FILE.subarray(0, 20))],
    ["the file is longer", cutFile({}, Buffer.concat([FILE, FILE]))],
    ["the file is not the announced one", cutFile({ sha256: "1".repeat(64) }, FILE)],
  ])("tries three times and then fails when %s", async (_case, answer) => {
    const { id, renderId } = await producerWithRender();
    server().next(answer, answer, answer);
    for (const [attempts, wait] of [
      [1, 30],
      [2, 60],
    ]) {
      await work();
      const state = await renderState(renderId);
      expect(state).toMatchObject({ status: "queued", attempts, error: "campaign_render_failed" });
      expect(Math.abs(state.wait - (wait as number))).toBeLessThanOrEqual(1);
      await expectNoFiles(id);
      await makeDue();
    }
    await work();
    expect(await renderState(renderId)).toMatchObject({ status: "failed", attempts: 3 });
    await makeDue();
    await work();
    expect(server().jobs).toHaveLength(3);
    await expectNoFiles(id);
  });

  it("hangs up and tries again when the answer goes silent", async () => {
    const { renderId } = await producerWithRender();
    shorten("setTimeout", 30_000, 50);
    server().next(holds().answer);
    await work();
    expect(server().cuts()).toBe(1);
    expect(await renderState(renderId)).toMatchObject({
      ...{ status: "queued", attempts: 1, error: "campaign_render_failed" },
    });
  });

  it("hangs up when the piece is neither accepted nor refused", async () => {
    const { renderId } = await producerWithRender();
    shorten("setTimeout", 90_000, 50);
    server().next(() => undefined);
    await work();
    expect(server().cuts()).toBe(1);
    expect(await renderState(renderId)).toMatchObject({ status: "queued", attempts: 1 });
  });
});

describe("restarts and races (H53, #1420)", () => {
  /** Starts a render that stays halfway until the test decides. */
  async function halfway() {
    const context = await producerWithRender();
    const hold = holds();
    server().next(hold.answer);
    const stopping = new AbortController();
    const working = work(stopping.signal);
    await waitUntilRunning(context.renderId);
    return { ...context, hold, stopping, working };
  }

  it("stops the render on the other side when it is canceled", async () => {
    const { headers, id, renderId, path, working } = await halfway();
    expect(await read(headers, path)).toMatchObject({ status: "running", progress: 40 });
    expect((await call(headers, "POST", `${path}/cancel`)).statusCode).toBe(200);
    await working;
    expect(server().cuts()).toBe(1);
    expect(await renderState(renderId)).toMatchObject({ status: "canceled", error: null });
    await expectNoFiles(id);
  });

  it("keeps no file when the cancel arrives as the last bytes do", async () => {
    const { headers, id, renderId, path, hold, working } = await halfway();
    await call(headers, "POST", `${path}/cancel`);
    hold.release();
    await working;
    expect(server().cuts()).toBe(0);
    expect(await renderState(renderId)).toMatchObject({ status: "canceled", hasFile: false });
    await expectNoFiles(id);
  });

  it("leaves nothing behind when the campaign is deleted meanwhile", async () => {
    const { id, hold, working } = await halfway();
    await pool.query("DELETE FROM campaigns WHERE id = $1", [id]);
    hold.release();
    await working;
    expect((await pool.query("SELECT 1 FROM campaign_renders")).rowCount).toBe(0);
    await expectNoFiles(id);
  });

  it("hands the render back when the worker stops, for the next one to take", async () => {
    const { renderId, stopping, working } = await halfway();
    stopping.abort();
    await working;
    expect(server().cuts()).toBe(1);
    expect(await renderState(renderId)).toEqual({
      ...{ status: "queued", attempts: 0, error: null, hasFile: false, isLeased: false, wait: 0 },
    });
    await work();
    expect(await renderState(renderId)).toMatchObject({ status: "succeeded", attempts: 0 });
  });

  const expire = () =>
    pool.query("UPDATE campaign_renders SET leased_until = now() - interval '1 second'");

  it("takes a lost worker's render again, and the lost one can no longer write", async () => {
    const { id, renderId } = await producerWithRender();
    const lost = (await claimNextRender()) as RenderLease;
    expect(await renewLease(lost, 40)).toBe(true);
    await work();
    expect(await renderState(renderId)).toMatchObject({ status: "running" });

    await expire();
    await work();
    expect(await renderState(renderId)).toMatchObject({
      ...{ status: "queued", attempts: 1, error: "campaign_render_failed" },
    });
    await makeDue();
    await work();
    expect(await renderState(renderId)).toMatchObject({ status: "succeeded", attempts: 1 });

    expect(await renewLease(lost, 90)).toBe(false);
    const task: RenderTask = {
      ...{ id: renderId, campaignId: id, pieceName: "Aviso", version: 1 },
      ...{ language: "es", format: "square", output: "png" },
    };
    const file = resultOf({ request: {} } as never) as unknown as MadeFile;
    const made = { ...file, companies: null };
    await expect(storeRender(lost, task, made, (async function* () {})())).rejects.toThrow(
      RenderLost,
    );
    const { rows } = await pool.query("SELECT storage_key FROM campaign_assets");
    expect(rows).toHaveLength(1);
    const stored = await getObjectIfPresent(rows[0].storage_key);
    expect(await stored?.Body?.transformToString()).toBe(FILE.toString());
  });

  it("removes the file a worker stored without living to record it", async () => {
    const { id, renderId } = await producerWithRender();
    await renewLease((await claimNextRender()) as RenderLease, 90);
    await putObject(`${renderFilesPrefix(id, renderId)}orphan`, FILE, "image/png");
    await putObject(`${renderFilesPrefix(id, renderId * 10)}other`, FILE, "image/png");
    await work();
    expect(await storedKeys(id)).toHaveLength(2);
    await expire();
    await work();
    expect(await storedKeys(id)).toEqual([`${renderFilesPrefix(id, renderId * 10)}other`]);
    expect(await renderState(renderId)).toMatchObject({ status: "queued", attempts: 1 });
  });

  it("does not count a try for a worker lost before the render started", async () => {
    const { renderId } = await producerWithRender();
    await claimNextRender();
    await work();
    expect(server().jobs).toEqual([]);
    await expire();
    await work();
    expect(await renderState(renderId)).toMatchObject({ status: "succeeded", attempts: 0 });
  });

  it("fails a render that keeps losing its worker", async () => {
    const { renderId } = await producerWithRender();
    for (let lost = 1; lost <= 3; lost += 1) {
      await makeDue();
      await renewLease((await claimNextRender()) as RenderLease, 10);
      await expire();
      const { recoverLostRenders } = await import("../../src/modules/campaigns/render-state.js");
      await recoverLostRenders();
    }
    expect(await renderState(renderId)).toMatchObject({ status: "failed", attempts: 3 });
  });
});

describe("progress for whoever reads campaigns (H53, #1420)", () => {
  async function follow(userId: number) {
    const app = await getApp();
    if (!app.server.listening) await app.listen({ host: "127.0.0.1", port: 0 });
    const { port } = app.server.address() as { port: number };
    const url = `http://127.0.0.1:${port}/api/realtime/stream?scopes=campaigns`;
    let text = "";
    const request = get(url, { headers: asUser(userId) }, (stream) => {
      stream.on("data", (chunk) => {
        text += chunk;
      });
      stream.on("error", () => undefined);
    });
    await expect.poll(() => text).toContain(": connected");
    return { text: () => text, close: () => request.destroy() };
  }

  it("sends each step, few times and without the text of the piece", async () => {
    const { producer, headers, id, renderId, path } = await producerWithRender();
    const reviewer = await createProducer();
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [reviewer]);
    const synthetic = await createCampaign(asUser(reviewer), "Synthetic");
    const [mine, theirs] = [await follow(producer), await follow(reviewer)];
    server().next((res, job) => {
      for (let percent = 1; percent <= 90; percent += 1) res.write(progress(percent));
      res.write(line({ type: "rendered", result: resultOf(job) }));
      res.end(FILE);
    });
    await work();
    await expect.poll(mine.text).toContain('"status":"succeeded"');
    const sent = mine.text().split("campaign.render.changed").length - 1;
    expect(sent).toBeLessThan(8);
    const { assetId } = (await read(headers, path)) as CampaignRender;
    expect(mine.text()).toContain(`"campaignId":${id}`);
    expect(mine.text()).toContain(`"id":${renderId}`);
    expect(mine.text()).toContain(`"assetId":${assetId}`);
    expect(mine.text()).not.toContain("Cambio de aula");
    await asked(asUser(reviewer), await createPiece(asUser(reviewer), synthetic.id));
    await expect.poll(theirs.text).toContain(`"campaignId":${synthetic.id}`);
    expect(theirs.text()).not.toContain(`"campaignId":${id}`);
    expect(mine.text()).not.toContain(`"campaignId":${synthetic.id}`);
    mine.close();
    theirs.close();
  });
});
