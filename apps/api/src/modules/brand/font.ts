import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { FONT_LOADED, type FontReading } from "./font-reading.js";

const run = promisify(execFile);

/** Far more than a font of 2 MB takes. */
const TIMEOUT_MS = 5000;
const MEMORY_MB = 128;

/** `tsup.config.ts` leaves the program next to the bundle; in the source, Node needs tsx for it. */
const isSource = import.meta.url.endsWith(".ts");
const PROGRAM = fileURLToPath(
  new URL(isSource ? "./font-process.ts" : "./font-process.js", import.meta.url),
);

async function readInProcess(bytes: Buffer): Promise<FontReading> {
  const running = run(
    process.execPath,
    [`--max-old-space-size=${MEMORY_MB}`, ...(isSource ? ["--import", "tsx"] : []), PROGRAM],
    // It needs none of the secrets of the API.
    { env: {}, timeout: TIMEOUT_MS, killSignal: "SIGKILL" },
  );
  // A program that ends before it takes the bytes closes the pipe, and `running` says why.
  running.child.stdin?.on("error", () => running.child.kill("SIGKILL"));
  running.child.stdin?.end(bytes);
  try {
    const { stdout } = await running;
    return JSON.parse(stdout.slice(FONT_LOADED.length)) as FontReading;
  } catch (error) {
    if ((error as { stdout?: string }).stdout?.startsWith(FONT_LOADED)) {
      return { problem: "unsupported" };
    }
    throw error;
  }
}

let previous: Promise<unknown> = Promise.resolve();

/**
 * #2138: a typeface that a piece can be drawn and measured with. A variable one has a single file
 * for many weights and would be measured in only one of them. Glyphs can be nested so that a small
 * file takes hours and all the memory to read. It has its own process, because a thread that runs
 * out of memory can take the API with it, and only one at a time.
 */
export function readFont(bytes: Buffer): Promise<FontReading> {
  const reading = previous.then(() => readInProcess(bytes));
  previous = Promise.allSettled([reading]);
  return reading;
}
