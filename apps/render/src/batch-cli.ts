import { readFile } from "node:fs/promises";
import { constants } from "node:os";
import { dirname, resolve } from "node:path";
import { exportBatch } from "./batch.js";
import { BATCH_USAGE, type BatchCommand, parseBatchArgs } from "./batch-args.js";
import { progressReporter, summary } from "./batch-progress.js";
import { brandFolderFrom, readBrandFolder } from "./brand/folder.js";
import { HACKUDC_2027 } from "./brand/hackudc-2027.js";
import { findWorkspaceRoot } from "./brand/library.js";
import { hyperframesEngine } from "./hyperframes.js";

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
const say = (line: string) => console.error(line);

let command: BatchCommand;
try {
  command = parseBatchArgs(process.argv.slice(2));
} catch (error) {
  say(`${messageOf(error)}\n${BATCH_USAGE}`);
  process.exit(1);
}

// pnpm runs the script inside apps/render; INIT_CWD is where the person typed it.
const fromTyped = (path: string) => resolve(process.env.INIT_CWD ?? process.cwd(), path);
const requestPath = fromTyped(command.requestPath);

const cancel = new AbortController();
let stopCode = 0;
// The handlers stay for the whole run: pnpm and tsx repeat a Ctrl+C the terminal already sent,
// and the second one must not end this process while it is still closing Chrome.
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
  process.on(signal, () => {
    if (cancel.signal.aborted) return;
    say("Stopping: closing the renders in course");
    stopCode = 128 + constants.signals[signal];
    cancel.abort();
  });
}

const repo = findWorkspaceRoot(process.cwd());
try {
  const manifest = await exportBatch(await readRequest(requestPath), {
    engine: hyperframesEngine,
    brand: HACKUDC_2027,
    brandRoots: {
      repo,
      files: await readBrandFolder(brandFolderFrom(repo, command.brandFolder)),
    },
    outDir: fromTyped(command.outDir),
    imagesFrom: dirname(requestPath),
    concurrency: command.concurrency,
    timeoutMs: command.timeoutMs,
    signal: cancel.signal,
    onEvent: progressReporter(say),
  });
  say(summary(manifest));
  console.log(JSON.stringify(manifest, null, 2));
  if (manifest.status !== "completed") process.exitCode = stopCode || 1;
} catch (error) {
  say(messageOf(error));
  process.exitCode = 1;
}

async function readRequest(path: string): Promise<unknown> {
  const text = await readFile(path, "utf8");
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${path} is not valid JSON: ${messageOf(error)}`);
  }
}
