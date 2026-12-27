import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { CampaignBatchFile, CampaignBatchManifest } from "@hackos/shared/campaign-render";
import { type BatchFile, type BatchFilesOptions, prepareBatch } from "./batch-files.js";
import {
  RenderCanceledError,
  RenderRequestError,
  RenderTimeoutError,
  type RunOptions,
} from "./render.js";

export const MANIFEST_FILE = "manifest.json";
/** Each video keeps a Chrome and an FFmpeg open, and the hosts have under 8 GiB (#748). */
export const MAX_CONCURRENCY = 3;
const MAX_ATTEMPTS = 2;

export interface BatchOptions extends BatchFilesOptions {
  /** How many files render at the same time: 1 when left out, `MAX_CONCURRENCY` at most. */
  concurrency?: number;
  /** Stops the renders in course and starts no more; the manifest is written all the same. */
  signal?: AbortSignal;
  onEvent?: (event: BatchEvent) => void;
}

type BatchStep =
  | { type: "started" }
  | { type: "progress"; percent: number }
  | { type: "retrying"; error: string }
  | { type: "finished"; outcome: CampaignBatchFile };

export type BatchEvent = BatchStep & {
  file: string;
  /** Files already finished, whatever their outcome. */
  done: number;
  total: number;
  /** Since this file started. */
  elapsedMs: number;
};

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * #1420: renders every piece of the request in each of its formats and outputs. Nothing is
 * written unless the whole request is valid. From there a file that fails does not stop the
 * others: the manifest, returned and written beside them, says what happened to each.
 */
export async function exportBatch(
  input: unknown,
  options: BatchOptions,
): Promise<CampaignBatchManifest> {
  const { outDir, engine, brand, concurrency = 1 } = options;
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > MAX_CONCURRENCY) {
    throw new RenderRequestError(`Concurrency goes from 1 to ${MAX_CONCURRENCY}`);
  }
  const batch = await prepareBatch(input, options);
  const startedAt = new Date().toISOString();
  const manifestPath = join(outDir, MANIFEST_FILE);
  await mkdir(outDir, { recursive: true });
  // The one of an earlier run would describe files this run is about to replace.
  await rm(manifestPath, { force: true });

  const files = await renderAll(batch, options, concurrency);

  const totals = countByStatus(files);
  const manifest: CampaignBatchManifest = {
    status: batchStatus(totals),
    startedAt,
    finishedAt: new Date().toISOString(),
    brand: brand.id,
    engine: { name: engine.name, version: engine.version },
    totals,
    files,
  };
  await writeFile(`${manifestPath}.tmp`, `${JSON.stringify(manifest, null, 2)}\n`);
  await rename(`${manifestPath}.tmp`, manifestPath);
  return manifest;
}

function countByStatus(files: CampaignBatchFile[]): CampaignBatchManifest["totals"] {
  const totals = { files: files.length, rendered: 0, failed: 0, canceled: 0 };
  for (const { status } of files) totals[status] += 1;
  return totals;
}

function batchStatus({ canceled, failed }: CampaignBatchManifest["totals"]) {
  if (canceled > 0) return "canceled";
  return failed > 0 ? "failed" : "completed";
}

async function renderAll(
  batch: BatchFile[],
  { signal, onEvent }: BatchOptions,
  concurrency: number,
): Promise<CampaignBatchFile[]> {
  const outcomes: CampaignBatchFile[] = [];
  const queue = batch.entries();
  let done = 0;

  async function renderNext(): Promise<void> {
    for (const [index, item] of queue) {
      if (signal?.aborted) {
        outcomes[index] = canceledFile(item);
        continue;
      }
      const start = performance.now();
      const report = (step: BatchStep) =>
        onEvent?.({
          ...step,
          file: item.file,
          done,
          total: batch.length,
          elapsedMs: performance.now() - start,
        });
      report({ type: "started" });
      const outcome = await renderFile(item, {
        signal,
        parallel: concurrency > 1,
        onStep: report,
      });
      outcomes[index] = outcome;
      done += 1;
      report({ type: "finished", outcome });
    }
  }

  await Promise.all(Array.from({ length: concurrency }, renderNext));
  return outcomes;
}

async function renderFile(
  item: BatchFile,
  { onStep, ...run }: Omit<RunOptions, "onProgress"> & { onStep: (step: BatchStep) => void },
): Promise<CampaignBatchFile> {
  const { file, render } = item;
  const start = performance.now();
  const spent = (attempts: number) => ({
    attempts,
    seconds: Math.round((performance.now() - start) / 100) / 10,
  });
  for (let attempt = 1; ; attempt += 1) {
    try {
      const { path: _path, ...result } = await render.run({
        ...run,
        onProgress: (percent) => onStep({ type: "progress", percent }),
      });
      return { file, status: "rendered", ...spent(attempt), result };
    } catch (error) {
      if (error instanceof RenderCanceledError) return canceledFile(item, error.survivors);
      const { request, template } = render;
      if (attempt === MAX_ATTEMPTS || error instanceof RenderTimeoutError) {
        const failure = { request, template, error: messageOf(error) };
        return { file, status: "failed", ...spent(attempt), ...failure };
      }
      onStep({ type: "retrying", error: messageOf(error) });
    }
  }
}

function canceledFile(
  { file, render: { request, template } }: BatchFile,
  survivors: readonly number[] = [],
): CampaignBatchFile {
  const canceled = { file, status: "canceled", request, template } as const;
  if (survivors.length === 0) return canceled;
  return { ...canceled, error: `Could not stop PID ${survivors.join(", ")}` };
}
