import { getEventListeners } from "node:events";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { hyperframesEngine } from "../src/hyperframes.js";
import { runProcess } from "../src/run-process.js";
import { isAlive } from "./fixtures/is-alive.js";

const FIXTURE = fileURLToPath(new URL("./fixtures/process-with-child.mjs", import.meta.url));
const onWindows = process.platform === "win32";

// #1420: real processes, because what matters is what the operating system still runs.
describe("runProcess", () => {
  let dir: string;
  let pidFile: string;
  let abort: AbortController;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "hackos-run-process-"));
    pidFile = join(dir, "pids.json");
    abort = new AbortController();
  });
  afterEach(async () => {
    if (existsSync(pidFile)) readPids().filter(isAlive).forEach(kill);
    await rm(dir, { recursive: true, force: true, maxRetries: 5 });
  });

  const readPids = (): number[] => JSON.parse(readFileSync(pidFile, "utf8"));
  const start = (args: string[], graceMs?: number) =>
    runProcess(process.execPath, args, { stdio: "ignore", signal: abort.signal, graceMs });

  async function abortOnceStarted(onStop: string, graceMs?: number) {
    const run = start([FIXTURE, pidFile, onStop], graceMs);
    await expect.poll(() => existsSync(pidFile), { timeout: 10_000 }).toBe(true);
    const pids = readPids();
    expect(pids.map(isAlive)).toEqual([true, true]);
    abort.abort();
    const end = await run;
    return { end, alive: pids.filter(isAlive) };
  }

  it("ends the process and what it started before settling", async () => {
    const { end, alive } = await abortOnceStarted("default");
    expect(alive).toEqual([]);
    expect(end).toEqual({ code: null, stopped: true, survivors: [] });
    expect(getEventListeners(abort.signal, "abort")).toEqual([]);
  });

  it("kills a process that ignores SIGTERM once the grace period ends", async () => {
    const { end, alive } = await abortOnceStarted("ignore-sigterm", 200);
    expect(alive).toEqual([]);
    expect(end).toEqual({ code: null, stopped: true, survivors: [] });
  });

  it.skipIf(onWindows)("lets the process close by itself and still reports the stop", async () => {
    const { end, alive } = await abortOnceStarted("finish-on-sigterm");
    expect(existsSync(`${pidFile}.asked`)).toBe(true);
    expect(alive).toEqual([]);
    expect(end.stopped).toBe(true);
  });

  it("starts nothing when the signal is already aborted", async () => {
    abort.abort();
    const end = await start([
      "-e",
      `require("fs").writeFileSync(${JSON.stringify(pidFile)}, "[]")`,
    ]);
    expect(end).toEqual({ code: null, stopped: true, survivors: [] });
    expect(existsSync(pidFile)).toBe(false);
  });

  it.each([0, 3])("reports exit code %i and leaves no listener on the signal", async (code) => {
    const end = await start(["-e", `process.exit(${code})`]);
    expect(end).toEqual({ code, stopped: false, survivors: [] });
    expect(getEventListeners(abort.signal, "abort")).toEqual([]);
  });

  it("gives whole lines of both outputs before it settles", async () => {
    const lines: string[] = [];
    const script =
      'process.stdout.write("one\\ntw"); setTimeout(() => { process.stdout.write("o\\n"); process.stderr.write("three"); }, 50)';
    await runProcess(process.execPath, ["-e", script], {
      stdio: ["ignore", "pipe", "pipe"],
      signal: abort.signal,
      onLine: (line) => lines.push(line),
    });
    expect(lines.toSorted((a, b) => a.localeCompare(b))).toEqual(["one", "three", "two"]);
  });

  it("rejects when the command cannot start", async () => {
    const run = runProcess(join(dir, "missing"), [], { signal: abort.signal });
    await expect(run).rejects.toThrow("ENOENT");
    expect(getEventListeners(abort.signal, "abort")).toEqual([]);
  });
});

describe("hyperframesEngine", () => {
  it("says the render did not finish in time", async () => {
    const job = { projectDir: "/work", outPath: "/work/out.mp4", stillAtSeconds: 2 };
    const render = hyperframesEngine.render({ ...job, output: "mp4" }, AbortSignal.abort());
    await expect(render).rejects.toThrow("HyperFrames did not finish in time (render)");
  });
});

function kill(pid: number) {
  process.kill(pid, "SIGKILL");
}
