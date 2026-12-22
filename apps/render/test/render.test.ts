import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import { findWorkspaceRoot } from "../src/brand/library.js";
import type { EngineJob, RenderEngine } from "../src/engine.js";
import { RenderRequestError, renderCampaign } from "../src/render.js";

// #1420: the contract around the engine. The engine itself is a stand-in that writes the
// composition it was given, so these tests run without Chrome or FFmpeg; the real
// HyperFrames render is checked by hand (docs/campaign-render.md).
class RecordingEngine implements RenderEngine {
  name = "recording";
  jobs: { job: EngineJob; html: string }[] = [];
  version = "1.2.3";
  async render(job: EngineJob) {
    const html = await readFile(join(job.projectDir, "index.html"), "utf8");
    this.jobs.push({ job, html });
    await writeFile(job.outPath, html);
  }
}

const brand = {
  brand: HACKUDC_2027,
  brandRoots: { repo: findWorkspaceRoot(process.cwd()), brandDir: null },
};

describe("renderCampaign", () => {
  let dir: string;
  let engine: RecordingEngine;
  const request = {
    template: "sample",
    format: "story",
    locale: "gl",
    output: "png",
    fields: { title: "Inscricións abertas", subtitle: "<b>HackUDC</b> & GPUL" },
  };

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "hackos-render-test-"));
    engine = new RecordingEngine();
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it("renders the template at the format size and reports how to reproduce it", async () => {
    const outPath = join(dir, "out", "story.png");
    const result = await renderCampaign(request, { ...brand, engine, outPath, timeoutMs: 1000 });

    const [{ job, html }] = engine.jobs as [{ job: EngineJob; html: string }];
    expect(job).toMatchObject({ output: "png", outPath, stillAtSeconds: 2 });
    expect(html).toContain('<html lang="gl">');
    expect(html).toContain('data-width="1080" data-height="1920"');
    expect(html).toContain("inset: 250px 80px 340px 80px");
    expect(html).toContain("&lt;b&gt;HackUDC&lt;/b&gt; &amp; GPUL");
    expect(html).not.toContain("<b>HackUDC</b>");

    const bytes = await readFile(outPath);
    expect(result).toEqual({
      request,
      template: { id: "sample", version: 1 },
      brand: "hackudc-2027",
      assets: [],
      engine: { name: "recording", version: "1.2.3" },
      width: 1080,
      height: 1920,
      durationSeconds: null,
      bytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      path: outPath,
    });
    expect(await readdir(join(dir, "out"))).toEqual(["story.png"]);
  });

  it("gives a video the template's duration", async () => {
    const outPath = join(dir, "screen.mp4");
    const result = await renderCampaign(
      { ...request, format: "screen", output: "mp4" },
      { ...brand, engine, outPath, timeoutMs: 1000 },
    );
    expect(result).toMatchObject({ width: 1920, height: 1080, durationSeconds: 4 });
  });

  it.each([
    ["an unknown template", { template: "poster" }, "Unknown template"],
    ["an unknown field", { fields: { title: "a", sponsor: "b" } }, "has no field sponsor"],
    ["a missing required field", { fields: { title: "  " } }, "needs title"],
    ["an invalid format", { format: "banner" }, "format"],
    [
      "a field longer than the template allows",
      { template: "announcement", fields: { headline: "a".repeat(41) } },
      "fewer characters in headline (40)",
    ],
  ])("refuses %s before starting the engine", async (_, change, message) => {
    const attempt = renderCampaign(
      { ...request, ...change },
      { ...brand, engine, outPath: join(dir, "x.png"), timeoutMs: 1000 },
    );
    await expect(attempt).rejects.toThrow(RenderRequestError);
    await expect(attempt).rejects.toThrow(message);
    expect(engine.jobs).toEqual([]);
  });

  it("refuses an image the template does not take", async () => {
    const attempt = renderCampaign(request, {
      ...brand,
      engine,
      images: { photo: join(dir, "photo.png") },
      outPath: join(dir, "x.png"),
      timeoutMs: 1000,
    });
    await expect(attempt).rejects.toThrow('Template "sample" has no image photo');
    expect(engine.jobs).toEqual([]);
  });

  it.each([
    ["no logo", {}, {}, "needs image logo"],
    ["an unknown surface", { logoSurface: "red" }, {}, "takes light or dark in logoSurface"],
  ])("refuses a sponsor piece with %s", async (_, extra, images, message) => {
    const attempt = renderCampaign(
      {
        ...request,
        template: "sponsor",
        fields: { headline: "Benvido!", sponsor: "Nimbora", ...extra },
      },
      { ...brand, engine, images, outPath: join(dir, "x.png"), timeoutMs: 1000 },
    );
    await expect(attempt).rejects.toThrow(message);
    expect(engine.jobs).toEqual([]);
  });

  it.each([
    ["no level", {}, "needs level"],
    ["a level of its own", { level: "panic" }, "takes info or change or urgent in level"],
  ])("refuses a notice with %s", async (_, extra, message) => {
    const attempt = renderCampaign(
      { ...request, template: "notice", fields: { headline: "Cea servida", ...extra } },
      { ...brand, engine, outPath: join(dir, "x.png"), timeoutMs: 1000 },
    );
    await expect(attempt).rejects.toThrow(message);
    expect(engine.jobs).toEqual([]);
  });

  it("refuses an output path whose extension does not match the output", async () => {
    const attempt = renderCampaign(request, {
      ...brand,
      engine,
      outPath: join(dir, "story.mp4"),
      timeoutMs: 1000,
    });
    await expect(attempt).rejects.toThrow("must end in .png");
  });

  it("removes the composition folder when the engine fails", async () => {
    engine.render = async () => {
      throw new Error("Chrome crashed");
    };
    const attempt = renderCampaign(request, {
      ...brand,
      engine,
      outPath: join(dir, "story.png"),
      timeoutMs: 1000,
    });
    await expect(attempt).rejects.toThrow("Chrome crashed");
    expect(await readdir(dir)).toEqual([]);
  });
});
