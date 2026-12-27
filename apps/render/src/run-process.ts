import { type SpawnOptions, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { isRunning, stopProcessTree } from "./process-tree.js";

const GRACE_MS = 5000;

export interface RunOptions extends Pick<SpawnOptions, "env" | "stdio"> {
  signal: AbortSignal;
  graceMs?: number;
  /** Every line the process writes to an output that is a pipe. */
  onLine?: (line: string) => void;
}

export interface ProcessEnd {
  code: number | null;
  /** The signal stopped the run before the process ended by itself. */
  stopped: boolean;
  /** PIDs of the run that not even a forced kill could end. */
  survivors: number[];
}

/**
 * Runs a command to its end. When the signal aborts, it settles only after the process and
 * everything it started are gone, so the caller can delete the files they were using.
 */
export async function runProcess(
  command: string,
  args: string[],
  { signal, graceMs = GRACE_MS, onLine, ...spawnOptions }: RunOptions,
): Promise<ProcessEnd> {
  if (signal.aborted) return { code: null, stopped: true, survivors: [] };
  const child = spawn(command, args, spawnOptions);
  for (const input of [child.stdout, child.stderr]) {
    if (input && onLine) createInterface({ input }).on("line", onLine);
  }
  const closed = new Promise<{ code: number | null }>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code) => resolve({ code }));
  });
  let onAbort = () => {};
  const aborted = new Promise<"aborted">((resolve) => {
    // A process that has just ended by itself, or never started, keeps its own outcome.
    onAbort = () => {
      if (child.pid && isRunning(child)) resolve("aborted");
    };
  });
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    const first = await Promise.race([closed, aborted]);
    if (first !== "aborted") return { code: first.code, stopped: false, survivors: [] };
    const survivors = await stopProcessTree(child, graceMs);
    if (survivors.length === 0) await closed;
    return { code: null, stopped: true, survivors };
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}
