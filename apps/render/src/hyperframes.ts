import { readdir, rename } from "node:fs/promises";
import { dirname, join } from "node:path";
import { type EngineJob, EngineStoppedError, type RenderEngine, VIDEO_FPS } from "./engine.js";
import { HyperframesOutput } from "./hyperframes-output.js";
import { packageRequire } from "./package-require.js";
import { runProcess } from "./run-process.js";

const STILL_DIR = "still";
const VIDEO_FILE = "render.mp4";
const HISTORY_DIR = ".history";

// Resolved through the package, not a path relative to this file, so it also works from a
// bundle or a container image (#1258).
const packageJsonPath = packageRequire.resolve("hyperframes/package.json");
const packageJson = packageRequire(packageJsonPath) as {
  version: string;
  bin: { hyperframes: string };
};
const binPath = join(dirname(packageJsonPath), packageJson.bin.hyperframes);

/**
 * One Chrome worker per render: the staging host shares under 8 GiB with every other
 * service (#748), and each extra worker costs about 256 MB. Outside files are refused so
 * a composition can only read what the template wrote into its own folder. The output
 * goes there too, because HyperFrames keeps its unfinished files beside it and leaves
 * them behind when it is killed.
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
    join(job.projectDir, VIDEO_FILE),
    "--format",
    "mp4",
    "--fps",
    String(VIDEO_FPS),
    "--quality",
    "looks",
    "--workers",
    "1",
    "--strict",
    "--refuse-outside-files",
  ];
}

/** What HyperFrames has to be told outside its arguments. */
export function hyperframesEnv(job: EngineJob): Record<string, string> {
  return {
    HYPERFRAMES_NO_TELEMETRY: "1",
    // Otherwise every still leaves a detached process of about 100 MB waiting for the next one.
    HYPERFRAMES_NO_WARM_CHECK: "1",
    // It keeps a copy of every composition for its undo; here it goes with the work folder.
    HYPERFRAMES_HISTORY_ROOT: join(job.projectDir, HISTORY_DIR),
    // It runs one video at a time per user account, and the wait would use up the timeout.
    ...(job.parallel && { HYPERFRAMES_RENDER_LOCK: "off" }),
  };
}

export const hyperframesEngine: RenderEngine = {
  name: "hyperframes",
  version: packageJson.version,
  async render(job, signal) {
    await run(job, signal);
    if (job.output === "mp4") {
      await rename(join(job.projectDir, VIDEO_FILE), job.outPath);
    } else {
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
 * Without `onProgress`, the output goes to stderr: a render can take minutes and must show
 * it, while stdout carries only the JSON result for whoever runs the command.
 */
async function run(job: EngineJob, signal: AbortSignal): Promise<void> {
  const args = hyperframesArgs(job);
  const output = job.onProgress && new HyperframesOutput(job.onProgress);
  const stream = output ? "pipe" : process.stderr;
  const { code, stopped, survivors } = await runProcess(process.execPath, [binPath, ...args], {
    env: { ...process.env, ...hyperframesEnv(job) },
    stdio: ["ignore", stream, stream],
    signal,
    onLine: (line) => output?.add(line),
  }).catch((error: Error) => {
    throw new Error(`Could not start HyperFrames: ${error.message}`);
  });
  if (stopped) {
    const left = survivors.length > 0 ? `; could not stop PID ${survivors.join(", ")}` : "";
    throw new EngineStoppedError(
      `HyperFrames did not finish in time (${args[0]})${left}`,
      survivors,
    );
  }
  const reason = output?.reason();
  if (code !== 0) {
    throw new Error(`HyperFrames ${args[0]} exited with ${code}${reason ? `: ${reason}` : ""}`);
  }
}
