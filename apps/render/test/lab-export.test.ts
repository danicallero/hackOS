import { existsSync } from "node:fs";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import { findWorkspaceRoot } from "../src/brand/library.js";
import { type EngineJob, EngineStoppedError } from "../src/engine.js";
import type { LabExportLine } from "../src/lab/exports.js";
import { type Lab, startLab } from "../src/lab/server.js";
import { eventually } from "./wait.js";

// #1420: exporting from the lab, with a stand-in for the engine: no Chrome or FFmpeg.

type Render = (job: EngineJob, signal: AbortSignal) => Promise<void>;

let dir: string;
let lab: Lab;
let render: Render;
let jobs: EngineJob[];
/** Settled renders, so a test can tell a canceled one has really ended. */
let ended: number;

const writeOutput: Render = (job) => writeFile(job.outPath, `rendered ${job.output}`);

/** Takes a moment to stop, as an engine that closes its processes does. */
const untilStopped: Render = (job, signal) =>
  new Promise((_resolve, reject) => {
    void writeFile(join(job.projectDir, "half.mp4"), "half");
    signal.addEventListener("abort", () => {
      setTimeout(() => {
        ended += 1;
        reject(new EngineStoppedError("stopped", []));
      }, 50);
    });
  });

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "hackos-lab-export-test-"));
  for (const name of ["TMPDIR", "TEMP", "TMP"]) vi.stubEnv(name, dir);
  jobs = [];
  ended = 0;
  render = writeOutput;
  lab = await startLab({
    engine: {
      name: "stand-in",
      version: "1",
      render(job, signal) {
        jobs.push(job);
        return render(job, signal);
      },
    },
    brand: HACKUDC_2027,
    brandRoots: { repo: findWorkspaceRoot(process.cwd()), files: {} },
    port: 0,
  });
});
afterEach(async () => {
  await lab.close();
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true, maxRetries: 5 });
});

const at = (path: string) => new URL(path, lab.url).href;

const sample = {
  request: { template: "sample", locale: "gl", fields: { title: "Portas abertas" } },
  formats: ["square"],
  outputs: ["png"],
};

const start = (body: object = sample, init: RequestInit = {}) =>
  fetch(at("/api/exports"), { method: "POST", body: JSON.stringify(body), ...init });

const linesIn = (text: string) =>
  text
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as LabExportLine);

const idIn = (lines: LabExportLine[]) =>
  lines.flatMap((line) => (line.type === "opened" ? [line.id] : []))[0] ?? "";

/** The id of an export still running, from the first thing it answers. */
async function opened(response: Response) {
  const first = await response.clone().body?.getReader().read();
  return idIn(linesIn(new TextDecoder().decode(first?.value)));
}

const cancel = (id: string) => fetch(at(`/api/exports/${id}/cancel`), { method: "POST" });

const exportFolders = async () =>
  (await readdir(dir)).filter((name) => name.startsWith("hackos-lab-export-"));

/** Everything left of the exports, below the folder of the lab. */
async function leftFiles() {
  const [folder] = await exportFolders();
  if (!folder) return [];
  const files = await readdir(join(dir, folder), { recursive: true, withFileTypes: true });
  return files.filter((file) => file.isFile()).map(({ name }) => name);
}

describe("exporting from the lab", () => {
  it("tells how each file goes and gives the finished ones", async () => {
    render = async (job, signal) => {
      job.onProgress?.(40);
      await writeOutput(job, signal);
    };
    const response = await start({
      ...sample,
      formats: ["square", "story"],
      outputs: ["png", "mp4"],
    });
    expect(response.headers.get("content-type")).toBe("application/x-ndjson");
    const lines = linesIn(await response.text());
    expect(lines.slice(0, 4).map(({ type }) => type)).toEqual([
      "opened",
      "started",
      "progress",
      "finished",
    ]);
    expect(lines.at(-1)).toEqual({
      type: "ended",
      status: "completed",
      totals: { files: 4, rendered: 4, failed: 0, canceled: 0 },
    });
    expect(JSON.stringify(lines)).not.toContain(dir);

    const file = await fetch(at(`/api/exports/${idIn(lines)}/sample-gl-story.mp4`));
    expect(await file.text()).toBe("rendered mp4");
    expect(file.headers.get("content-type")).toBe("video/mp4");
    expect(file.headers.get("content-disposition")).toBe(
      'attachment; filename="sample-gl-story.mp4"',
    );
  });

  it("goes on after a file that fails, says why and does not offer it", async () => {
    render = async (job, signal) => {
      if (job.outPath.includes("square")) throw new Error("FFmpeg not found");
      await writeOutput(job, signal);
    };
    const lines = linesIn(await (await start({ ...sample, formats: ["square", "story"] })).text());
    expect(lines).toContainEqual(
      expect.objectContaining({
        type: "finished",
        outcome: expect.objectContaining({ status: "failed", error: "FFmpeg not found" }),
      }),
    );
    expect(lines.at(-1)).toMatchObject({ status: "failed", totals: { rendered: 1, failed: 1 } });
    const id = idIn(lines);
    expect((await fetch(at(`/api/exports/${id}/sample-gl-square.png`))).status).toBe(404);
    expect((await fetch(at(`/api/exports/${id}/sample-gl-story.png`))).status).toBe(200);
  });

  it.each([
    [
      "a result nobody confirmed",
      {
        ...sample,
        request: { template: "winners", locale: "gl", fields: { prize: "a", project: "b" } },
      },
      "must say whether it is already public",
    ],
    ["no format", { ...sample, formats: [] }, "pieces.0.formats"],
    [
      "an image by its path",
      { ...sample, images: { logo: "/etc/hostname" } },
      "no longer has logo",
    ],
    [
      "an image path inside the request",
      { ...sample, request: { ...sample.request, images: { logo: "/etc/hostname" } } },
      null,
    ],
  ])("never takes %s", async (_, body, message) => {
    const response = await start(body);
    if (message === null) {
      // Dropped, not refused: only images the lab holds reach the renderer.
      expect(linesIn(await response.text()).at(-1)).toMatchObject({ status: "completed" });
      return;
    }
    expect(response.status).toBe(422);
    expect(((await response.json()) as { message: string }).message).toContain(message);
    expect(jobs).toEqual([]);
    expect(await leftFiles()).toEqual([]);
  });

  it("keeps the files of the last export only, and those when the next one is refused", async () => {
    const first = idIn(linesIn(await (await start()).text()));
    const png = (id: string) => fetch(at(`/api/exports/${id}/sample-gl-square.png`));
    expect((await start({ ...sample, formats: [] })).status).toBe(422);
    expect((await png(first)).status).toBe(200);
    const second = idIn(linesIn(await (await start()).text()));
    expect((await png(first)).status).toBe(404);
    expect((await png(second)).status).toBe(200);
    expect((await leftFiles()).sort((a, b) => a.localeCompare(b))).toEqual([
      "manifest.json",
      "sample-gl-square.png",
    ]);
  });

  it("serves the finished files by name, never by path, and to its own page only", async () => {
    const id = idIn(linesIn(await (await start()).text()));
    for (const name of [
      "manifest.json",
      "..%2f..%2fpackage.json",
      "%2fetc%2fhostname",
      "constructor",
    ]) {
      expect((await fetch(at(`/api/exports/${id}/${name}`))).status, name).toBe(404);
    }
    const { hostname, port, host } = new URL(lab.url);
    const statusOf = (path: string, method: string, headers: Record<string, string>) =>
      new Promise((resolve, reject) => {
        httpRequest({ hostname, port, path, method, headers }, (response) => {
          response.resume();
          resolve(response.statusCode);
        })
          .on("error", reject)
          .end();
      });
    const calls = [
      ["/api/exports", "POST"],
      [`/api/exports/${id}/cancel`, "POST"],
      [`/api/exports/${id}/sample-gl-square.png`, "GET"],
    ] as const;
    for (const [path, method] of calls) {
      expect(await statusOf(path, method, { Host: "lab.example.com" }), path).toBe(403);
      expect(await statusOf(path, method, { Host: host, Origin: "http://example.com" })).toBe(403);
    }
    expect(jobs).toHaveLength(1);
  });
});

describe("stopping an export", () => {
  beforeEach(() => {
    render = (job, signal) => (job.output === "png" ? writeOutput : untilStopped)(job, signal);
  });
  const withVideo = { ...sample, outputs: ["png", "mp4"] };
  const whenRendering = () => eventually(() => expect(jobs).toHaveLength(2));

  it("runs one at a time, and cancels only the one that is asked for", async () => {
    const running = await start(withVideo);
    const id = await opened(running);
    await whenRendering();
    const other = await start();
    expect(other.status).toBe(409);
    await other.text();
    expect((await cancel("unknown")).status).toBe(404);
    expect(ended).toBe(0);

    expect((await cancel(id)).status).toBe(200);
    expect(linesIn(await running.text()).at(-1)).toMatchObject({
      status: "canceled",
      totals: { rendered: 1, canceled: 1 },
    });
    expect(ended).toBe(1);
    expect((await fetch(at(`/api/exports/${id}/sample-gl-square.png`))).status).toBe(200);
    expect((await leftFiles()).sort((a, b) => a.localeCompare(b))).toEqual([
      "manifest.json",
      "sample-gl-square.png",
    ]);

    render = writeOutput;
    expect(linesIn(await (await start()).text()).at(-1)).toMatchObject({ status: "completed" });
  });

  it("ends when its page closes, and the lab takes another", async () => {
    const page = new AbortController();
    // Read at the end: a response that nothing holds is collected, which closes its connection.
    const running = await start(withVideo, { signal: page.signal });
    await whenRendering();
    page.abort();
    await expect(running.text()).rejects.toThrow();
    await eventually(() => expect(ended).toBe(1));
    render = writeOutput;
    await eventually(async () => expect((await start()).status).toBe(200));
  });

  it("ends when the lab stops, which leaves no folder", async () => {
    const running = await start(withVideo);
    await whenRendering();
    const [folder] = await exportFolders();
    expect(existsSync(join(dir, folder as string))).toBe(true);
    await lab.close();
    expect(ended).toBe(1);
    expect(linesIn(await running.text()).at(-1)).toMatchObject({ status: "canceled" });
    expect(await readdir(dir)).toEqual([]);
  });
});
