import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import { findWorkspaceRoot } from "../src/brand/library.js";
import type { EngineJob, RenderEngine } from "../src/engine.js";
import { RenderRequestError, renderCampaign } from "../src/render.js";
import { writeStandInArt } from "./stand-in-art.js";

// #1420: the contract around the engine. The engine itself is a stand-in that writes the
// composition it was given, so these tests run without Chrome or FFmpeg; the real
// HyperFrames render is checked by hand (docs/features/campaign-render.md).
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
  brandRoots: { repo: findWorkspaceRoot(process.cwd()), files: {} },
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

  it("draws a blank field as one left out", async () => {
    const { subtitle: _, ...fields } = request.fields;
    const outPath = join(dir, "blank.png");
    const render = (given: Record<string, string>) =>
      renderCampaign({ ...request, fields: given }, { ...brand, engine, outPath, timeoutMs: 1000 });
    await render(fields);
    await render({ ...fields, subtitle: "  " });
    expect(engine.jobs[1]?.html).toBe(engine.jobs[0]?.html);
  });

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
      colors: {},
      fonts: {},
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

  it("renders and reports an odd-sided format as a video with even sides", async () => {
    const outPath = join(dir, "link-preview.mp4");
    const result = await renderCampaign(
      { ...request, format: "link-preview", output: "mp4" },
      { ...brand, engine, outPath, timeoutMs: 1000 },
    );
    expect(result).toMatchObject({ width: 1200, height: 628 });
    expect(engine.jobs[0]?.html).toContain('data-width="1200" data-height="628"');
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
    ...["0", "-3", "03", "1.5", "3 ", "tres", "1000"].map((number): [string, object, string] => [
      `"${number}" as what is left`,
      { template: "countdown", fields: { number, after: "días" } },
      "a whole number from 1 to 999 in number",
    ]),
    ...["0", "080", "10000"].map((count): [string, object, string] => [
      `"${count}" as a number of places`,
      { template: "places-left", fields: { count } },
      "a whole number from 1 to 9999 in count",
    ]),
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

// H60: this layer cannot look a result up, so it asks the caller and keeps the answer.
describe("what a piece reveals", () => {
  let dir: string;
  const engine = new RecordingEngine();
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "hackos-render-test-"));
    engine.jobs = [];
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  const winner = { prize: "Mellor proxecto", project: "Marea" };
  const render = async (
    template: string,
    fields: Record<string, string>,
    confirmed?: string[],
    notYet?: string[],
  ) => {
    // What matters here is whether the engine starts.
    const files = await writeStandInArt(join(dir, "art"));
    return renderCampaign(
      {
        template,
        format: "screen",
        locale: "gl",
        output: "png",
        fields,
        confirmedPublic: confirmed,
        notPublicYet: notYet,
      },
      {
        brand: HACKUDC_2027,
        brandRoots: { ...brand.brandRoots, files },
        engine,
        outPath: join(dir, "x.png"),
        timeoutMs: 1000,
      },
    );
  };

  it.each([
    ["the winners", winner, undefined, "reveals winners;"],
    ["the winners, with another statement", winner, ["member-names"], "reveals winners;"],
    ["the names", { ...winner, members: "Uxía" }, ["winners"], "reveals member-names;"],
    ["either", { ...winner, members: "Uxía" }, [], "reveals winners, member-names;"],
  ])("refuses a piece when nobody says %s may be shown", async (_, fields, confirmed, message) => {
    const attempt = render("winners", fields, confirmed);
    await expect(attempt).rejects.toThrow(RenderRequestError);
    await expect(attempt).rejects.toThrow(message);
    expect(engine.jobs).toEqual([]);
  });

  it("refuses a statement about something the piece does not show", async () => {
    await expect(render("winners", winner, ["winners", "member-names"])).rejects.toThrow(
      "does not reveal member-names",
    );
    await expect(render("notice", { headline: "Cea", level: "info" }, ["winners"])).rejects.toThrow(
      "does not reveal winners",
    );
    await expect(render("winners", winner, ["everything"])).rejects.toThrow("confirmedPublic");
    expect(engine.jobs).toEqual([]);
  });

  it("renders once both are confirmed, and the result keeps the statement", async () => {
    const confirmed = ["winners", "member-names"];
    const result = await render("winners", { ...winner, members: "Uxía Lema" }, confirmed);
    expect(result.request.confirmedPublic).toEqual(confirmed);
    expect(engine.jobs).toHaveLength(1);
  });

  it("renders a result that is not public yet when the request says so, never a name", async () => {
    const result = await render("winners", winner, undefined, ["winners"]);
    expect(result.request.notPublicYet).toEqual(["winners"]);
    expect(engine.jobs).toHaveLength(1);
    const named = { ...winner, members: "Uxía Lema" };
    await expect(render("winners", named, undefined, ["winners"])).rejects.toThrow(
      "reveals member-names;",
    );
    await expect(render("winners", named, ["winners"], ["member-names"])).rejects.toThrow(
      "notPublicYet",
    );
    expect(engine.jobs).toHaveLength(1);
  });

  it("refuses statements that contradict each other or the piece", async () => {
    await expect(render("winners", winner, ["winners"], ["winners"])).rejects.toThrow(
      "is public and is not",
    );
    await expect(
      render("notice", { headline: "Cea", level: "info" }, undefined, ["winners"]),
    ).rejects.toThrow("does not reveal winners");
    expect(engine.jobs).toEqual([]);
  });

  it("asks nothing of a piece that reveals nothing", async () => {
    const result = await render("notice", { headline: "Cea servida", level: "info" });
    expect(result.request.confirmedPublic).toBeUndefined();
  });
});
