/** Lines for programs: `@hf-progress`, `@hf-result`, `@hf-diagnostic`. */
const MACHINE = "@hf-";
const PROGRESS = "@hf-progress ";
const FAILURE_MARK = "✗";
const KEPT_LINES = 40;
const REASON_MAX_LENGTH = 600;

/**
 * Reads what HyperFrames prints when its output is not a terminal: one `@hf-progress` line
 * with JSON per step, and on failure a line that starts with a cross and explains it.
 */
export class HyperframesOutput {
  readonly #onProgress: (percent: number) => void;
  readonly #lines: string[] = [];

  constructor(onProgress: (percent: number) => void) {
    this.#onProgress = onProgress;
  }

  add(line: string): void {
    if (line.startsWith(PROGRESS)) {
      const percent = percentOf(line.slice(PROGRESS.length));
      if (percent !== null) this.#onProgress(percent);
      return;
    }
    const text = line.trim();
    if (!text || text.startsWith(MACHINE)) return;
    this.#lines.push(text);
    if (this.#lines.length > KEPT_LINES) this.#lines.shift();
  }

  /** What HyperFrames said about its failure, or its last line. */
  reason(): string {
    const from = this.#lines.findLastIndex((line) => line.startsWith(FAILURE_MARK));
    const text = from === -1 ? this.#lines.slice(-1) : this.#lines.slice(from);
    return text.join(" ").replace(FAILURE_MARK, "").trim().slice(0, REASON_MAX_LENGTH);
  }
}

function percentOf(json: string): number | null {
  try {
    const { pct } = JSON.parse(json) as { pct?: unknown };
    return typeof pct === "number" ? pct : null;
  } catch {
    return null;
  }
}
