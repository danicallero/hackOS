import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CAMPAIGN_FORMAT_IDS } from "@hackos/shared/campaign-render";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type BatchEvent, type BatchOptions, exportBatch } from "../src/batch.js";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import { findWorkspaceRoot } from "../src/brand/library.js";
import { type EngineJob, EngineStoppedError } from "../src/engine.js";
import { runProcess } from "../src/run-process.js";
import { isAlive } from "./fixtures/is-alive.js";

const PROCESS_WITH_CHILD = fileURLToPath(
  new URL("./fixtures/process-with-child.mjs", import.meta.url),
);

type Render = (job: EngineJob, signal: AbortSignal) => Promise<void>;

const writeOutput: Render = (job) => writeFile(job.outPath, `rendered ${job.output}`);

/** Settles as an engine does when it is told to stop. */
const untilStopped: Render = (_, signal) =>
  new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(new EngineStoppedError("stopped", [])));
  });

// #1420: the batch around the engine, with a stand-in for it: no Chrome or FFmpeg.
describe("exportBatch", () => {
  let dir: string;
  let outDir: string;
  let started: string[];
  let events: BatchEvent[];

  const launch = {
    template: "sample",
    name: "launch",
    locale: "gl",
    fields: { title: "Inscricións abertas" },
    formats: ["square"],
    outputs: ["png"],
  };

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "hackos-batch-test-"));
    outDir = join(dir, "out");
    started = [];
    events = [];
  });
  afterEach(() => rm(dir, { recursive: true, force: true, maxRetries: 5 }));

  function run(pieces: unknown, render: Render = writeOutput, options: Partial<BatchOptions> = {}) {
    return exportBatch(
      { pieces },
      {
        engine: {
          name: "stand-in",
          version: "1.2.3",
          render(job, signal) {
            started.push(job.outPath.slice(outDir.length + 1));
            return render(job, signal);
          },
        },
        brand: HACKUDC_2027,
        brandRoots: { repo: findWorkspaceRoot(process.cwd()), brandDir: null },
        outDir,
        imagesFrom: dir,
        timeoutMs: 60_000,
        onEvent: (event) => events.push(event),
        ...options,
      },
    );
  }

  const readManifest = async () =>
    JSON.parse(await readFile(join(outDir, "manifest.json"), "utf8")) as unknown;

  it("renders each piece in its formats and outputs and describes every file", async () => {
    const manifest = await run([
      { ...launch, formats: ["square", "story"], outputs: ["png", "mp4"] },
      { ...launch, name: undefined, locale: "en", fields: { title: "Doors open" } },
    ]);

    const names = [
      "launch-gl-square.png",
      "launch-gl-square.mp4",
      "launch-gl-story.png",
      "launch-gl-story.mp4",
      "sample-en-square.png",
    ];
    expect(manifest.files.map(({ file }) => file)).toEqual(names);
    expect(new Set(await readdir(outDir))).toEqual(new Set([...names, "manifest.json"]));
    expect(manifest).toMatchObject({
      status: "completed",
      brand: "hackudc-2027",
      engine: { name: "stand-in", version: "1.2.3" },
      totals: { files: 5, rendered: 5, failed: 0, canceled: 0 },
    });
    expect(manifest.files[3]).toMatchObject({
      status: "rendered",
      attempts: 1,
      result: {
        request: { template: "sample", locale: "gl", format: "story", output: "mp4" },
        template: { id: "sample", version: 1 },
        width: 1080,
        height: 1920,
        durationSeconds: 4,
        bytes: "rendered mp4".length,
        sha256: createHash("sha256").update("rendered mp4").digest("hex"),
      },
    });
    expect(JSON.stringify(manifest)).not.toContain(JSON.stringify(dir).slice(1, -1));
    expect(await readManifest()).toEqual(manifest);
  });

  it('takes "all" as the six formats', async () => {
    const manifest = await run([{ ...launch, formats: "all" }]);
    expect(manifest.files.map(({ file }) => file)).toEqual(
      CAMPAIGN_FORMAT_IDS.map((format) => `launch-gl-${format}.png`),
    );
  });

  it("reports every problem of the request once and starts nothing", async () => {
    const attempt = run([
      launch,
      { ...launch, name: "empty", formats: "all", fields: {} },
      { ...launch, name: "poster", template: "poster" },
      { ...launch, name: "photo", images: { logo: "logo.png" } },
      launch,
    ]);
    await expect(attempt).rejects.toThrow(
      [
        "The batch is not valid:",
        '- Piece 2 (empty): Template "sample" needs title',
        '- Piece 3 (poster): Unknown template "poster"',
        '- Piece 4 (photo): Template "sample" has no image logo',
        "- launch-gl-square.png would be written twice: give the pieces different names",
      ].join("\n"),
    );
    expect(started).toEqual([]);
    expect(existsSync(outDir)).toBe(false);
  });

  it.each([
    ["is not set", () => null, "set HACKOS_BRAND_DIR"],
    ["lacks a file", () => dir, "Brand file missing: brand-dir:"],
  ])("notices before the first render that the brand folder %s", async (_, brandDir, message) => {
    const sheet = { ...launch, name: "sheet", template: "brand-sheet", fields: {} };
    const brandRoots = { repo: findWorkspaceRoot(process.cwd()), brandDir: brandDir() };
    const attempt = run([launch, sheet], writeOutput, { brandRoots });
    await expect(attempt).rejects.toThrow("Piece 2 (sheet)");
    await expect(attempt).rejects.toThrow(message);
    expect(started).toEqual([]);
  });

  it.each([
    ["no pieces", [], "pieces"],
    ["a name that is a path", [{ ...launch, name: "../launch" }], "pieces.0.name"],
    ["an unknown format", [{ ...launch, formats: ["banner"] }], 'Use "all" or a list of'],
    ["no outputs", [{ ...launch, outputs: [] }], "pieces.0.outputs"],
    ["a key nobody reads", [{ ...launch, confirmPublic: ["winners"] }], "confirmPublic"],
  ])("refuses %s", async (_, pieces, message) => {
    await expect(run(pieces)).rejects.toThrow(message);
    expect(started).toEqual([]);
  });

  it.each([0, 1.5, 4])("refuses to render %d files at the same time", async (concurrency) => {
    await expect(run([launch], writeOutput, { concurrency })).rejects.toThrow("from 1 to 3");
  });

  it("goes on after a failure, which it tries twice, and leaves no trace of it", async () => {
    const manifest = await run(
      [{ ...launch, formats: ["square", "story", "screen"] }],
      async (job, signal) => {
        if (!job.outPath.includes("story")) return writeOutput(job, signal);
        await writeFile(join(job.projectDir, "half.png"), "half");
        throw new Error("Chrome crashed");
      },
    );
    expect(started).toEqual([
      "launch-gl-square.png",
      "launch-gl-story.png",
      "launch-gl-story.png",
      "launch-gl-screen.png",
    ]);
    expect(manifest).toMatchObject({
      status: "failed",
      totals: { files: 3, rendered: 2, failed: 1, canceled: 0 },
    });
    expect(manifest.files[1]).toMatchObject({
      status: "failed",
      attempts: 2,
      error: "Chrome crashed",
      request: { format: "story" },
      template: { id: "sample", version: 1 },
    });
    expect(new Set(await readdir(outDir))).toEqual(
      new Set(["launch-gl-square.png", "launch-gl-screen.png", "manifest.json"]),
    );
  });

  it("counts a file that comes out at the second attempt as rendered", async () => {
    let attempts = 0;
    const manifest = await run([launch], async (job, signal) => {
      attempts += 1;
      if (attempts === 1) throw new Error("Chrome crashed");
      await writeOutput(job, signal);
    });
    expect(manifest.files[0]).toMatchObject({ status: "rendered", attempts: 2 });
    expect(events.map(({ type }) => type)).toEqual(["started", "retrying", "finished"]);
  });

  it("does not repeat a render that used up its time", async () => {
    const manifest = await run([launch], untilStopped, { timeoutMs: 20 });
    expect(manifest.files[0]).toMatchObject({ status: "failed", attempts: 1, error: "stopped" });
    expect(started).toHaveLength(1);
  });

  it("renders one file at a time unless told otherwise, and never more than told", async () => {
    let running = 0;
    let most = 0;
    const parallel = new Set<boolean | undefined>();
    const count: Render = async (job, signal) => {
      running += 1;
      most = Math.max(most, running);
      parallel.add(job.parallel);
      await new Promise((resolve) => setTimeout(resolve, 10));
      await writeOutput(job, signal);
      running -= 1;
    };
    const pieces = [{ ...launch, formats: "all" }];
    await run(pieces, count);
    expect([most, ...parallel]).toEqual([1, false]);

    most = 0;
    parallel.clear();
    const manifest = await run(pieces, count, { concurrency: 2 });
    expect([most, ...parallel]).toEqual([2, true]);
    expect(manifest.files.map(({ file }) => file)).toEqual(
      CAMPAIGN_FORMAT_IDS.map((format) => `launch-gl-${format}.png`),
    );
  });

  it("tells how far it is, file by file", async () => {
    await run([{ ...launch, formats: ["square", "story"] }], async (job, signal) => {
      job.onProgress?.(50);
      await writeOutput(job, signal);
    });
    expect(events.map(({ type, file, done, total }) => [type, file, done, total])).toEqual([
      ["started", "launch-gl-square.png", 0, 2],
      ["progress", "launch-gl-square.png", 0, 2],
      ["finished", "launch-gl-square.png", 1, 2],
      ["started", "launch-gl-story.png", 1, 2],
      ["progress", "launch-gl-story.png", 1, 2],
      ["finished", "launch-gl-story.png", 2, 2],
    ]);
  });

  it("removes the manifest of an earlier run before it replaces its files", async () => {
    await mkdir(outDir);
    await writeFile(join(outDir, "manifest.json"), "{}");
    let seen: boolean | undefined;
    await run([launch], async (job, signal) => {
      seen = existsSync(join(outDir, "manifest.json"));
      await writeOutput(job, signal);
    });
    expect(seen).toBe(false);
  });

  it("ends the processes of a canceled render, starts no more and says so", async () => {
    const cancel = new AbortController();
    const pidFile = join(dir, "pids.json");
    const batch = run(
      [{ ...launch, formats: ["square", "story", "screen"] }],
      async (job, signal) => {
        if (job.outPath.includes("square")) return writeOutput(job, signal);
        const { survivors } = await runProcess(process.execPath, [PROCESS_WITH_CHILD, pidFile], {
          stdio: "ignore",
          signal,
        });
        throw new EngineStoppedError("stopped", survivors);
      },
      { signal: cancel.signal },
    );
    await expect.poll(() => existsSync(pidFile), { timeout: 10_000 }).toBe(true);
    const pids = JSON.parse(readFileSync(pidFile, "utf8")) as number[];
    cancel.abort();
    const manifest = await batch;

    expect(pids.filter(isAlive)).toEqual([]);
    expect(started).toEqual(["launch-gl-square.png", "launch-gl-story.png"]);
    expect(manifest.status).toBe("canceled");
    expect(manifest.totals).toEqual({ files: 3, rendered: 1, failed: 0, canceled: 2 });
    expect(manifest.files.map(({ status }) => status)).toEqual([
      "rendered",
      "canceled",
      "canceled",
    ]);
    expect(manifest.files[1]).not.toHaveProperty("error");
    expect(await readdir(outDir)).toEqual(["launch-gl-square.png", "manifest.json"]);
    expect(await readManifest()).toEqual(manifest);
  });

  it("names the processes it could not end", async () => {
    const cancel = new AbortController();
    const manifest = await run(
      [launch],
      async () => {
        cancel.abort();
        throw new EngineStoppedError("stopped", [4321]);
      },
      { signal: cancel.signal },
    );
    expect(manifest.files[0]).toMatchObject({
      status: "canceled",
      error: "Could not stop PID 4321",
    });
  });
});
