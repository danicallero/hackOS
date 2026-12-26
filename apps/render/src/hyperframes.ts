import { spawn } from "node:child_process";
import { readdir, rename } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import type { EngineJob, RenderEngine } from "./engine.js";

const STILL_DIR = "still";

// Resolved through the package, not a path relative to this file, so it also works from a
// bundle or a container image (#1258).
const require = createRequire(import.meta.url);
const packageJsonPath = require.resolve("hyperframes/package.json");
const packageJson = require(packageJsonPath) as {
  version: string;
  bin: { hyperframes: string };
};
const binPath = join(dirname(packageJsonPath), packageJson.bin.hyperframes);

/**
 * One Chrome worker per render: the staging host shares under 8 GiB with every other
 * service (#748), and each extra worker costs about 256 MB. Outside files are refused so
 * a composition can only read what the template wrote into its own folder.
 */
export function hyperframesArgs(job: EngineJob): string[] {
  if (job.output === "png") {
    return [
      "snapshot",
      job.projectDir,
      "--at",
      String(job.stillAtSeconds),
      "--no-end",
      "--output",
      join(job.projectDir, STILL_DIR),
    ];
  }
  return [
    "render",
    job.projectDir,
    "--output",
    job.outPath,
    "--format",
    "mp4",
    "--quality",
    "looks",
    "--workers",
    "1",
    "--strict",
    "--refuse-outside-files",
  ];
}

export const hyperframesEngine: RenderEngine = {
  name: "hyperframes",
  version: packageJson.version,
  async render(job, signal) {
    await run(hyperframesArgs(job), signal);
    if (job.output === "png") {
      const dir = join(job.projectDir, STILL_DIR);
      const stills = (await readdir(dir)).filter((name) => name.endsWith(".png"));
      if (stills.length !== 1) {
        throw new Error(`Expected one still from HyperFrames, found ${stills.length}`);
      }
      await rename(join(dir, stills[0]!), job.outPath);
    }
  },
};

/**
 * Progress goes to stderr: a render can take minutes and must show it, while stdout
 * carries only the JSON result for whoever runs the command.
 */
function run(args: string[], signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [binPath, ...args], {
      env: { ...process.env, HYPERFRAMES_NO_TELEMETRY: "1" },
      stdio: ["ignore", process.stderr, process.stderr],
      signal,
    });
    child.on("error", (error) => {
      reject(
        signal.aborted
          ? new Error(`HyperFrames did not finish in time (${args[0]})`)
          : new Error(`Could not start HyperFrames: ${error.message}`),
      );
    });
    child.on("close", (code) => {
      if (code === 0) resolve();
      else if (!signal.aborted) reject(new Error(`HyperFrames ${args[0]} exited with ${code}`));
    });
  });
}
