import { createHash, timingSafeEqual } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import {
  CAMPAIGN_RENDER_JOB_MAX_BYTES,
  type CampaignRenderRefusal,
  type CampaignRenderResult,
} from "@hackos/shared/campaign-render";
import { checkLibrary } from "../brand/check.js";
import { EngineStoppedError } from "../engine.js";
import { HttpError, pathOf, readBody, sendJson } from "../http.js";
import { composePiece, type PreparedRender, prepareRender, RenderRequestError } from "../render.js";
import { storeJob } from "./job.js";
import { previewOf } from "./preview.js";
import { RenderReply } from "./reply.js";
import { type SelfCheckOptions, selfCheck } from "./self-check.js";
import { Slot } from "./slot.js";

export type WorkerLog = (message: string, data?: Record<string, unknown>) => void;

export interface WorkerOptions extends SelfCheckOptions {
  secret: string;
  /** 0 takes any free port. */
  port: number;
  heartbeatMs?: number;
  checkRetryMs?: number;
  log: WorkerLog;
  /** Processes of a render that could not be killed: only ending the container gets rid of them. */
  onStuck: (pids: readonly number[]) => void;
}

export interface RenderWorker {
  port: number;
  /** Cancels the render in course, waits until it has cleaned up and stops listening. */
  close(): Promise<void>;
}

const UPLOAD_LIMIT_MS = 60_000;
/** Time for the last answer to leave before its connection is closed. */
const LAST_ANSWER_MS = 1000;

class Refusal extends Error {
  constructor(
    readonly status: number,
    readonly code: CampaignRenderRefusal["code"],
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** #1420: renders one campaign piece per request, for the API and nobody else. */
export async function startRenderWorker({
  secret,
  port,
  heartbeatMs = 10_000,
  checkRetryMs = 30_000,
  log,
  onStuck,
  ...render
}: WorkerOptions): Promise<RenderWorker> {
  const { repo, workDir, ...drawing } = render;
  const slot = new Slot();
  /** Apart from renders, so nobody waits for one, and one at a time, to leave them their memory. */
  const previews = new Slot();
  let stopping = false;
  let checkTimer: NodeJS.Timeout | undefined;
  /** Why the last self-check failed; null once one has passed. */
  let checkProblem: string | null = "The first self-check has not finished";

  async function checkItself(): Promise<void> {
    try {
      await slot.run(({ signal }) => selfCheck(render, signal));
      checkProblem = null;
      log("ready");
    } catch (error) {
      if (stopping) return;
      reportStuck(error);
      checkProblem = messageOf(error);
      log("self-check failed", { error: checkProblem });
      checkTimer = setTimeout(checkItself, checkRetryMs);
    }
  }

  function reportStuck(error: unknown): void {
    const cause = error instanceof Error ? error.cause : undefined;
    if (cause instanceof EngineStoppedError && cause.survivors.length > 0) onStuck(cause.survivors);
  }

  async function problems(): Promise<string[]> {
    const found = checkProblem === null ? [] : [checkProblem];
    return [...found, ...(await checkLibrary(drawing.brand, repo))];
  }

  async function answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    response.setHeader("Cache-Control", "no-store");
    const route = `${request.method} ${pathOf(request)}`;
    if (route === "GET /readyz") {
      const found = stopping ? ["The worker is stopping"] : await problems();
      sendJson(response, found.length === 0 ? 200 : 503, { problems: found });
      return;
    }
    if (route !== "POST /renders" && route !== "POST /previews") {
      throw new HttpError(404, "Not found");
    }
    if (!isAuthorized(request, secret)) {
      throw new Refusal(401, "unauthorized", "Missing or wrong secret");
    }
    if (route === "POST /previews") {
      if (stopping) throw new Refusal(503, "stopping", "The worker is stopping", 10);
      if (previews.taken) throw new Refusal(503, "busy", "Another preview is in course", 1);
      await previews.run((controller) => {
        stopWithCaller(request, response, controller);
        return previewTo(request, response, controller.signal);
      });
      response.end();
      return;
    }
    const found = await problems();
    if (stopping) throw new Refusal(503, "stopping", "The worker is stopping", 10);
    if (found.length > 0) throw new Refusal(503, "not_ready", found.join("; "), 30);
    if (slot.taken) throw new Refusal(503, "busy", "Another render is in course", 5);
    await slot.run((controller) => {
      stopWithCaller(request, response, controller);
      return renderTo(request, response, controller.signal);
    });
    // Ended only now, so a caller that sees the end finds the worker free.
    response.end();
  }

  /** Only writes HTML, so it needs no Chrome. */
  async function previewTo(
    request: IncomingMessage,
    response: ServerResponse,
    signal: AbortSignal,
  ): Promise<void> {
    const dir = await mkdtemp(join(workDir, "preview-"));
    try {
      const job = await storeJob(await readJob(request, response), dir);
      signal.throwIfAborted();
      const { request: asked, images, brand: files, colors } = job;
      const piece = await composePiece(asked, {
        ...{ brand: drawing.brand, brandRoots: { repo, files }, colors, images },
      });
      signal.throwIfAborted();
      await writeJson(response, await previewOf(piece));
    } finally {
      await rm(dir, { recursive: true, force: true, maxRetries: 10 });
    }
  }

  async function renderTo(
    request: IncomingMessage,
    response: ServerResponse,
    signal: AbortSignal,
  ): Promise<void> {
    const dir = await mkdtemp(join(workDir, "render-"));
    try {
      const job = await storeJob(await readJob(request, response), dir);
      const outPath = join(dir, `piece.${job.request.output}`);
      const prepared = await prepareRender(job.request, {
        ...drawing,
        ...{
          brandRoots: { repo, files: job.brand },
          colors: job.colors,
          images: job.images,
          outPath,
        },
      });
      await play(prepared, new RenderReply(response, heartbeatMs), signal);
    } finally {
      await rm(dir, { recursive: true, force: true, maxRetries: 10 });
    }
  }

  async function play(
    { request: { template, format, locale, output }, run }: PreparedRender,
    reply: RenderReply,
    signal: AbortSignal,
  ): Promise<void> {
    const start = performance.now();
    // Never the piece's text, which can hold a result or a name.
    const report = (outcome: string, error?: unknown) =>
      log("render", {
        ...{ template, format, locale, output, outcome },
        ...(error !== undefined && { error: messageOf(error) }),
        seconds: Math.round((performance.now() - start) / 100) / 10,
      });
    let result: CampaignRenderResult;
    try {
      // The slot already keeps renders apart; the engine's own queue would use up the timeout.
      const onProgress = (percent: number) => reply.progress(percent);
      result = await run({ signal, onProgress, parallel: true });
    } catch (error) {
      reply.failed(error);
      report(signal.aborted ? "canceled" : "failed", error);
      reportStuck(error);
      return;
    }
    try {
      await reply.file(result, signal);
    } catch (error) {
      report("not delivered", error);
      throw error;
    }
    report("rendered");
  }

  const listener = (request: IncomingMessage, response: ServerResponse) => {
    answer(request, response).catch((error: unknown) => {
      // A half-sent answer has no other way to say it is not whole.
      if (response.headersSent) response.destroy();
      else refuse(response, error, log);
    });
  };
  const server = createServer({ requestTimeout: UPLOAD_LIMIT_MS }, listener);
  // Without this Node asks for the body at once, before anybody looks at whose turn it is.
  server.on("checkContinue", listener);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, resolve);
  });
  void checkItself();

  return {
    port: (server.address() as AddressInfo).port,
    async close() {
      stopping = true;
      clearTimeout(checkTimer);
      const closed = new Promise((resolve) => server.close(resolve));
      await Promise.all([slot.cancel(), previews.cancel()]);
      const cut = setTimeout(() => server.closeAllConnections(), LAST_ANSWER_MS);
      await closed;
      clearTimeout(cut);
    },
  };
}

/** Called with the turn already taken: a caller that waits for it sends its images only now. */
function readJob(request: IncomingMessage, response: ServerResponse): Promise<Buffer> {
  if (request.headers.expect) response.writeContinue();
  return readBody(request, CAMPAIGN_RENDER_JOB_MAX_BYTES);
}

/**
 * The work stops with its caller. Before the answer starts, a cancel has to cut the upload it may
 * still be reading.
 */
function stopWithCaller(
  request: IncomingMessage,
  response: ServerResponse,
  controller: AbortController,
): void {
  response.once("close", () => controller.abort());
  controller.signal.addEventListener("abort", () => {
    if (!response.headersSent) request.destroy();
  });
  if (response.closed) controller.abort();
}

/** Settles once it has left, or its caller has, and not before: until then it takes memory. */
async function writeJson(response: ServerResponse, body: unknown): Promise<void> {
  response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
  await new Promise<void>((resolve, reject) => {
    response.once("close", resolve);
    response.write(JSON.stringify(body), (error) => (error ? reject(error) : resolve()));
  });
}

/** Compared as hashes, which have one length and take the same time whatever was sent. */
function isAuthorized({ headers }: IncomingMessage, secret: string): boolean {
  const hash = (text: string) => createHash("sha256").update(text).digest();
  return timingSafeEqual(hash(headers.authorization ?? ""), hash(`Bearer ${secret}`));
}

function refuse(response: ServerResponse, error: unknown, log: WorkerLog): void {
  const { status, retryAfterSeconds, ...refusal } = refusalOf(error);
  // Whoever writes leaves its previews halfway all the time.
  if (status === 500 && !response.closed) log("request failed", { error: refusal.message });
  if (retryAfterSeconds) response.setHeader("Retry-After", retryAfterSeconds);
  sendJson(response, status, refusal satisfies CampaignRenderRefusal);
}

function refusalOf(
  error: unknown,
): CampaignRenderRefusal & { status: number; retryAfterSeconds?: number } {
  const message = messageOf(error);
  if (error instanceof Refusal) {
    const { status, code, retryAfterSeconds } = error;
    return { status, code, message, retryAfterSeconds };
  }
  if (error instanceof RenderRequestError) {
    return { status: 422, code: "invalid_request", message, parts: error.parts };
  }
  if (error instanceof HttpError) {
    const { status } = error;
    return { status, code: status === 413 ? "too_large" : "bad_request", message };
  }
  return { status: 500, code: "failed", message };
}
