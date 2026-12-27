import type { CampaignBatchFile, CampaignBatchManifest } from "@hackos/shared/campaign-render";
import { describe, expect, it } from "vitest";
import type { BatchEvent } from "../src/batch.js";
import { parseBatchArgs } from "../src/batch-args.js";
import { progressReporter, summary } from "../src/batch-progress.js";
import { HyperframesOutput } from "../src/hyperframes-output.js";

describe("parseBatchArgs", () => {
  it("renders one file at a time with five minutes each unless told otherwise", () => {
    expect(parseBatchArgs(["--request", "launch.json", "--out", "renders"])).toEqual({
      requestPath: "launch.json",
      outDir: "renders",
      concurrency: 1,
      timeoutMs: 300_000,
    });
  });

  it.each([
    ["no request", ["--out", "renders"], "--request is required"],
    ["no output folder", ["--request", "a.json"], "--out is required"],
    ["no renders at all", ["--request", "a", "--out", "b", "--concurrency", "0"], "--concurrency"],
    ["a timeout with decimals", ["--request", "a", "--out", "b", "--timeout", "1.5"], "--timeout"],
    ["an unknown option", ["--request", "a", "--out", "b", "--quiet"], "quiet"],
  ])("rejects %s", (_, argv, message) => {
    expect(() => parseBatchArgs(argv)).toThrow(message);
  });
});

describe("progressReporter", () => {
  const request = {
    template: "sample",
    format: "square",
    locale: "gl",
    output: "mp4",
    fields: {},
  } as const;
  const template = { id: "sample", version: 1 };
  const file = "launch.mp4";
  const at = { file, done: 0, total: 2, elapsedMs: 4200 };

  function linesFor(events: BatchEvent[]): string[] {
    const lines: string[] = [];
    events.forEach(progressReporter((line) => lines.push(line)));
    return lines;
  }

  it("writes a line for every tenth of a render, from the start again on a retry", () => {
    const percents = [5, 12, 15, 31].map((percent) => ({ ...at, type: "progress", percent }));
    const lines = linesFor([
      { ...at, type: "started" },
      ...(percents as BatchEvent[]),
      { ...at, type: "retrying", error: "Chrome crashed" },
      { ...at, type: "progress", percent: 11.6 },
    ]);
    expect(lines).toEqual([
      "[0/2] launch.mp4: rendering",
      "[0/2] launch.mp4: 12% (4 s)",
      "[0/2] launch.mp4: 31% (4 s)",
      "[0/2] launch.mp4: failed, trying once more (4 s): Chrome crashed",
      "[0/2] launch.mp4: 11% (4 s)",
    ]);
  });

  it.each<[string, CampaignBatchFile]>([
    [
      "failed: Chrome crashed",
      {
        file,
        status: "failed",
        attempts: 2,
        seconds: 4,
        request,
        template,
        error: "Chrome crashed",
      },
    ],
    ["canceled", { file, status: "canceled", request, template }],
    [
      "canceled: Could not stop PID 7",
      { file, status: "canceled", request, template, error: "Could not stop PID 7" },
    ],
  ])("ends a file with %s", (text, outcome) => {
    expect(linesFor([{ ...at, done: 1, type: "finished", outcome }])).toEqual([
      `[1/2] launch.mp4: ${text} (4 s)`,
    ]);
  });

  it("sums the batch up", () => {
    const manifest: CampaignBatchManifest = {
      status: "canceled",
      startedAt: "2027-02-01T10:00:00.000Z",
      finishedAt: "2027-02-01T10:01:05.000Z",
      brand: "hackudc-2027",
      engine: { name: "stand-in", version: "1" },
      totals: { files: 7, rendered: 4, failed: 1, canceled: 2 },
      files: [],
    };
    expect(summary(manifest)).toBe("4 of 7 files rendered, 1 failed, 2 canceled in 65 s");
  });
});

// The lines are the ones HyperFrames 0.10.57 prints without a terminal.
describe("HyperframesOutput", () => {
  function read(lines: string[]) {
    const percents: number[] = [];
    const output = new HyperframesOutput((percent) => percents.push(percent));
    for (const line of lines) output.add(line);
    return { percents, reason: output.reason() };
  }

  it("takes the progress and keeps it out of the reason", () => {
    const { percents, reason } = read([
      "Checking browser...",
      '@hf-progress {"code":"compile","pct":5}',
      '@hf-progress {"code":"capture","done":61,"total":120,"pct":58}',
      '@hf-progress {"code":"capture"}',
      "@hf-progress {",
    ]);
    expect(percents).toEqual([5, 58]);
    expect(reason).toBe("Checking browser...");
  });

  it("explains a failure with what follows the last cross", () => {
    const { reason } = read([
      "Browser: env",
      "",
      "✗  FFmpeg not found",
      "",
      '   Configured path does not exist: HYPERFRAMES_FFMPEG_PATH="/nope"',
      '@hf-diagnostic {"version":1,"operation":"render","code":"RENDER_FAILED"}',
    ]);
    expect(reason).toBe(
      'FFmpeg not found Configured path does not exist: HYPERFRAMES_FFMPEG_PATH="/nope"',
    );
  });

  it("has no reason when nothing was printed", () => {
    expect(read([]).reason).toBe("");
  });
});
