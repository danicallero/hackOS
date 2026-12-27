import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CampaignBatchManifest } from "@hackos/shared/campaign-render";
import { type BatchEvent, type BatchOptions, exportBatch } from "../batch.js";
import { HttpError } from "../http.js";
import type { LabImages } from "./images.js";

/** What the page reads while an export runs, one per line. */
export type LabExportLine =
  | { type: "opened"; id: string }
  | BatchEvent
  | ({ type: "ended" } & Pick<CampaignBatchManifest, "status" | "totals">)
  | { type: "broken"; message: string };

type Write = (line: LabExportLine) => void;

interface LastExport {
  id: string;
  dir: string;
  /** Path on disk of each finished file, by its name. */
  files: Map<string, string>;
}

/** Per file, as in the commands. */
const TIMEOUT_MS = 300_000;

/**
 * The exports asked for from the page, one at a time, through the same `exportBatch` as the
 * command. Only the files of the last one are kept, in a private temporary folder.
 */
export class LabExports {
  private folder: string | null = null;
  private last: LastExport | null = null;
  private running: { cancel: AbortController; ended: Promise<void> } | null = null;
  private closed = false;

  constructor(
    private readonly options: Pick<BatchOptions, "engine" | "brand" | "brandRoots">,
    private readonly images: LabImages,
  ) {}

  /** `left` aborts when nobody is reading any more. */
  async run(body: string, write: Write, left: AbortSignal): Promise<void> {
    if (this.closed) throw new HttpError(503, "The lab is stopping");
    if (this.running) {
      throw new HttpError(409, "Another export is running: wait for it or cancel it");
    }
    const cancel = new AbortController();
    const ended = this.export(body, write, AbortSignal.any([left, cancel.signal]));
    this.running = { cancel, ended };
    try {
      await ended;
    } finally {
      this.running = null;
    }
  }

  /** The export ends by itself once its processes have. */
  cancel(id: string): void {
    if (this.last?.id !== id) throw new HttpError(404, "Not found");
    this.running?.cancel.abort();
  }

  /** Looked up among the files the last export finished, never joined to a folder. */
  pathOf(id: string, name: string): string | undefined {
    return this.last?.id === id ? this.last.files.get(name) : undefined;
  }

  async close(): Promise<void> {
    this.closed = true;
    this.running?.cancel.abort();
    await this.running?.ended.catch(() => {});
    if (this.folder) await rm(this.folder, { recursive: true, force: true, maxRetries: 10 });
  }

  private async export(body: string, write: Write, signal: AbortSignal): Promise<void> {
    const { request, images, formats, outputs } = JSON.parse(body) as {
      request?: object;
      images?: Record<string, string>;
      formats?: unknown;
      outputs?: unknown;
    };
    const piece = { ...request, formats, outputs, images: this.images.pathsOf(images ?? {}) };
    this.folder ??= await mkdtemp(join(tmpdir(), "hackos-lab-export-"));
    const id = randomUUID();
    const mine: LastExport = { id, dir: join(this.folder, id), files: new Map() };
    const previous = this.last;
    try {
      const { status, totals } = await exportBatch(
        { pieces: [piece] },
        {
          ...this.options,
          outDir: mine.dir,
          imagesFrom: this.folder,
          timeoutMs: TIMEOUT_MS,
          signal,
          onEvent: (event) => {
            // The first event says the request was valid; a refused one keeps the earlier files.
            if (this.last !== mine) {
              this.last = mine;
              write({ type: "opened", id });
            }
            if (event.type === "finished" && event.outcome.status === "rendered") {
              mine.files.set(event.file, join(mine.dir, event.file));
            }
            write(event);
          },
        },
      );
      write({ type: "ended", status, totals });
    } finally {
      if (previous && this.last === mine) {
        await rm(previous.dir, { recursive: true, force: true, maxRetries: 10 });
      }
    }
  }
}
