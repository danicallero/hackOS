import { type ChildProcess, execFileSync, spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { win32 } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const POLL_MS = 50;
const FORCE_LIMIT_MS = 10_000;
const TASKKILL = win32.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "taskkill.exe");

interface ProcessRow {
  pid: number;
  parent: number;
  /** Tells a process from a later one that got the same PID. */
  startedAt: string;
}

/**
 * Asks the child to stop, gives it `graceMs` to close what it opened, then kills whatever
 * is left of its tree. Returns the PIDs that survived even that.
 *
 * Signalling a process group is not enough: Puppeteer starts Chrome in a group of its own,
 * and moving the child to one too would take the terminal's Ctrl+C away from it.
 */
export async function stopProcessTree(child: ChildProcess, graceMs: number): Promise<number[]> {
  if (process.platform === "win32") return stopWindowsTree(child);
  const tree = new ProcessTree(child.pid!);
  child.kill("SIGTERM");
  const forceAt = performance.now() + graceMs;
  while (isRunning(child) && performance.now() < forceAt) {
    await delay(POLL_MS);
    tree.refresh();
  }
  const giveUpAt = performance.now() + FORCE_LIMIT_MS;
  let alive = tree.refresh();
  while (alive.length > 0 && performance.now() < giveUpAt) {
    alive.forEach(forceKill);
    await delay(POLL_MS);
    alive = tree.refresh();
  }
  return alive;
}

export function isRunning(child: ChildProcess): boolean {
  return child.exitCode === null && child.signalCode === null;
}

/** Remembers every member seen, because one whose parent ends first is no longer below it. */
class ProcessTree {
  readonly #startedAt = new Map<number, string>();

  constructor(rootPid: number) {
    const root = listProcesses().find(({ pid }) => pid === rootPid);
    if (root) this.#startedAt.set(rootPid, root.startedAt);
    this.refresh();
  }

  refresh(): number[] {
    const rows = listProcesses();
    const running = new Map(rows.map((row) => [row.pid, row.startedAt]));
    for (const [pid, startedAt] of this.#startedAt) {
      if (running.get(pid) !== startedAt) this.#startedAt.delete(pid);
    }
    let found: ProcessRow[];
    do {
      found = rows.filter(
        (row) => this.#startedAt.has(row.parent) && !this.#startedAt.has(row.pid),
      );
      for (const row of found) this.#startedAt.set(row.pid, row.startedAt);
    } while (found.length > 0);
    return [...this.#startedAt.keys()];
  }
}

/** `/proc` on Linux, because slim container images come without `ps`. */
function listProcesses(): ProcessRow[] {
  return process.platform === "linux" ? listFromProc() : listFromPs();
}

function listFromProc(): ProcessRow[] {
  return readdirSync("/proc")
    .filter((name) => /^\d+$/.test(name))
    .flatMap((name) => {
      const stat = readStat(name);
      // The command name is in parentheses and may hold spaces, so fields count from its end.
      const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
      const [state, parent] = fields;
      if (!parent || isDead(state!)) return [];
      return [{ pid: Number(name), parent: Number(parent), startedAt: fields[19]! }];
    });
}

function readStat(pid: string): string {
  try {
    return readFileSync(`/proc/${pid}/stat`, "utf8");
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === "ENOENT" || code === "ESRCH") return "";
    throw error;
  }
}

function listFromPs(): ProcessRow[] {
  const table = execFileSync("/bin/ps", ["-A", "-o", "pid=,ppid=,state=,lstart="], {
    encoding: "utf8",
  });
  return table.split("\n").flatMap((line) => {
    const [pid, parent, state, ...startedAt] = line.trim().split(/\s+/);
    if (!state || isDead(state)) return [];
    return [{ pid: Number(pid), parent: Number(parent), startedAt: startedAt.join(" ") }];
  });
}

/** A zombie runs nothing and holds no memory or files; it only waits for its parent. */
function isDead(state: string): boolean {
  return state.startsWith("Z") || state.startsWith("X");
}

function forceKill(pid: number): void {
  try {
    process.kill(pid, "SIGKILL");
  } catch (error) {
    // A process that may not be killed stays in the tree and is reported as a survivor.
    const { code } = error as NodeJS.ErrnoException;
    if (code !== "ESRCH" && code !== "EPERM") throw error;
  }
}

/**
 * Windows has no signal to ask with, and once the child is gone nothing leads to its own
 * children, so `taskkill` ends the whole tree at once. It returns while they are still
 * closing, and its answer names each process and its parent, which for the child is us.
 */
async function stopWindowsTree(child: ChildProcess): Promise<number[]> {
  const { stdout, stderr } = spawnSync(TASKKILL, ["/T", "/F", "/PID", String(child.pid)], {
    encoding: "utf8",
    windowsHide: true,
  });
  if (isRunning(child)) child.kill("SIGKILL");
  const pids = new Set([child.pid!]);
  for (const [, pid] of `${stdout}${stderr}`.matchAll(/PID (\d+)/g)) pids.add(Number(pid));
  pids.delete(process.pid);
  const giveUpAt = performance.now() + FORCE_LIMIT_MS;
  let alive = [...pids].filter(exists);
  while (alive.length > 0 && performance.now() < giveUpAt) {
    await delay(POLL_MS);
    alive = alive.filter(exists);
  }
  return alive;
}

function exists(pid: number): boolean {
  try {
    return process.kill(pid, 0);
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== "ESRCH";
  }
}
