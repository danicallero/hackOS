import { createHash } from "node:crypto";
import { type IncomingMessage, request as overHttp } from "node:http";
import { request as overHttps } from "node:https";
import { text } from "node:stream/consumers";
import { setTimeout as sleep } from "node:timers/promises";
import { brandColorsSchema } from "@hackos/shared/brand-colors";
import type {
  CampaignPiecePreview,
  CampaignRenderEvent,
  CampaignRenderJob,
  CampaignRenderRefusal,
} from "@hackos/shared/campaign-render";
import { CAMPAIGN_VIDEO_MAX_MB } from "@hackos/shared/campaigns";
import { ERROR_REASONS, type ErrorReason } from "@hackos/shared/error-reasons";
import { z } from "zod";
import { config } from "../../config.js";
import { captureError } from "../../runtime/logging.js";

/** The upload of the images and the checks before the first line of the answer. */
const ACCEPT_TIMEOUT_MS = 90_000;
/** Someone is looking at the form meanwhile. */
const PREVIEW_TIMEOUT_MS = 20_000;
/** The worker writes a line every 10 s at least. */
const SILENCE_TIMEOUT_MS = 30_000;
const MAX_LINE_BYTES = 1024 * 1024;
const DEFAULT_WAIT_SECONDS = 10;
const MAX_WAIT_SECONDS = 300;
export const UNREACHABLE_WAIT_SECONDS = 30;

/**
 * Why there is no file. `wait`: nobody tried it, so it goes back to the queue for free;
 * `retry`: it broke, up to a few times; `give_up`: the same request would never work.
 */
export class RenderFailure extends Error {
  constructor(
    readonly next: "wait" | "retry" | "give_up",
    /** Null while another render is in course: that is just the queue. */
    readonly reason: ErrorReason | null,
    message: string,
    readonly waitSeconds = DEFAULT_WAIT_SECONDS,
  ) {
    super(message);
  }
}

export const unavailable = (message: string, seconds?: number) =>
  new RenderFailure("wait", ERROR_REASONS.CAMPAIGN_RENDER_UNAVAILABLE, message, seconds);
const broken = (message: string) =>
  new RenderFailure("retry", ERROR_REASONS.CAMPAIGN_RENDER_FAILED, message);
const refused = (message: string) =>
  new RenderFailure("give_up", ERROR_REASONS.CAMPAIGN_RENDER_REFUSED, message);

const madeFile = z.object({
  template: z.object({ id: z.string(), version: z.number().int() }),
  brand: z.string(),
  colors: brandColorsSchema.default({}),
  fonts: z.record(z.string(), z.string()).default({}),
  assets: z.array(z.object({ source: z.string(), sha256: z.string() })),
  engine: z.object({ name: z.string(), version: z.string() }),
  durationSeconds: z.number().positive().nullable(),
  bytes: z
    .number()
    .int()
    .positive()
    .max(CAMPAIGN_VIDEO_MAX_MB * 1024 * 1024),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});
export type MadeFile = z.infer<typeof madeFile>;

export interface RenderCall<T> {
  signal: AbortSignal;
  onProgress: (percent: number) => void;
  /** Reading `bytes` to the end proves they are the whole file; otherwise it throws. */
  receive: (made: MadeFile, bytes: AsyncIterable<Buffer>) => Promise<T>;
}

/** Nothing got to the render worker, so nothing was tried. */
const NOT_REACHED = new Set([
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "UND_ERR_CONNECT_TIMEOUT",
]);

function connectionFailure(error: unknown): RenderFailure {
  const { cause } = error as { cause?: { code?: string; message?: string } };
  const message = `No answer from the render worker (${cause?.code ?? cause?.message ?? String(error)})`;
  if (cause?.message === "unexpected redirect") return misdeployed(message);
  return NOT_REACHED.has(cause?.code ?? "")
    ? unavailable(message, UNREACHABLE_WAIT_SECONDS)
    : broken(message);
}

/** Somebody has to fix the deployment, and what is queued is not to blame. */
function misdeployed(message: string): RenderFailure {
  captureError("worker", new Error(message), { queue: "campaign-renders" });
  return unavailable(message, UNREACHABLE_WAIT_SECONDS);
}

const jobHeaders = () => ({
  authorization: `Bearer ${config.RENDER_SECRET}`,
  "content-type": "application/json",
});

/**
 * `body` holds up to 60 MB of images, so it only leaves once the render worker says it is its turn.
 * `fetch` cannot wait for that answer.
 */
async function askForPreview(body: Buffer, signal: AbortSignal): Promise<Response> {
  const url = new URL("/previews", config.RENDER_WORKER_URL);
  const request = url.protocol === "https:" ? overHttps : overHttp;
  const answer = await new Promise<IncomingMessage>((resolve, reject) => {
    const asked = request(url, {
      method: "POST",
      headers: { ...jobHeaders(), "content-length": body.length, expect: "100-continue" },
      signal,
    });
    asked.once("continue", () => asked.end(body));
    asked.once("response", resolve);
    asked.on("error", (cause) => reject(new Error("The request was cut", { cause })));
  });
  const { statusCode, headers } = answer;
  const page = await text(answer);
  answer.destroy();
  return new Response(page || null, {
    status: statusCode,
    headers: {
      "content-type": headers["content-type"] ?? "",
      "retry-after": headers["retry-after"] ?? "",
    },
  });
}

function askForRender(job: CampaignRenderJob, signal: AbortSignal) {
  return fetch(new URL("/renders", config.RENDER_WORKER_URL), {
    method: "POST",
    headers: jobHeaders(),
    body: JSON.stringify(job),
    redirect: "error",
    signal,
  });
}

const isWebPage = ({ headers }: Response) =>
  headers.get("content-type")?.startsWith("text/html") ?? false;

/**
 * The piece as a page. The render worker writes one at a time, so this waits for its turn; it
 * stops there too as soon as `caller` leaves.
 */
export async function previewRemotely(
  job: CampaignRenderJob,
  caller: AbortSignal,
): Promise<CampaignPiecePreview> {
  const signal = AbortSignal.any([caller, AbortSignal.timeout(PREVIEW_TIMEOUT_MS)]);
  const cut = (error: unknown) => {
    const failure = connectionFailure(error);
    if (!caller.aborted) captureError("worker", failure, { during: "campaign-preview" });
    throw failure;
  };
  const body = Buffer.from(JSON.stringify(job));
  for (;;) {
    const response = await askForPreview(body, signal).catch(cut);
    if (isWebPage(response)) throw misdeployed("A web page answers at RENDER_WORKER_URL");
    if (response.status === 200) return (await response.json().catch(cut)) as CampaignPiecePreview;
    const refusal = await refusalOf(response);
    const isBusy = refusal.next === "wait" && refusal.reason === null;
    if (!isBusy) throw refusal;
    await sleep(refusal.waitSeconds * 1000, undefined, { signal }).catch(() => {
      throw unavailable("The render worker was busy with other previews");
    });
  }
}

/** Asks for one render and hands its file over. Aborting `signal` stops it on the other side. */
export async function renderRemotely<T>(
  job: CampaignRenderJob,
  { signal, onProgress, receive }: RenderCall<T>,
): Promise<T> {
  const hangUp = new AbortController();
  try {
    const response = await within(ACCEPT_TIMEOUT_MS, hangUp, () =>
      askForRender(job, AbortSignal.any([signal, hangUp.signal])),
    ).catch((error: unknown) => {
      throw connectionFailure(error);
    });
    if (response.status !== 200 || !response.body) throw await refusalOf(response);
    if (isWebPage(response)) throw misdeployed("A web page answers at RENDER_WORKER_URL");
    const answer = new Answer(response.body, hangUp);
    const made = await answer.untilRendered(onProgress);
    return await receive(made, answer.file(made));
  } finally {
    // An answer nobody reads to the end would keep the render going.
    hangUp.abort();
  }
}

/** `hangUp` closes the connection when `work` does not finish in time. */
async function within<T>(
  limitMs: number,
  hangUp: AbortController,
  work: () => Promise<T>,
): Promise<T> {
  const timer = setTimeout(() => hangUp.abort(), limitMs);
  try {
    return await work();
  } finally {
    clearTimeout(timer);
  }
}

/** What the render worker says about the piece itself; the same one would never work. */
const ABOUT_THE_PIECE = new Set<unknown>([
  "bad_request",
  "invalid_request",
  "too_large",
] satisfies CampaignRenderRefusal["code"][]);

/**
 * Only an answer with the worker's own codes says something about the piece. Any other comes from
 * whatever is at a wrong `RENDER_WORKER_URL`, or from a proxy in between.
 */
async function refusalOf(response: Response): Promise<RenderFailure> {
  const { code, message } = (await response.json().catch(() => ({}))) as Partial<
    Pick<CampaignRenderRefusal, "code" | "message">
  >;
  const detail = `The render worker answered ${response.status} ${code ?? ""}: ${message ?? ""}`;
  if (response.status === 503) {
    const asked = Number(response.headers.get("retry-after")) || DEFAULT_WAIT_SECONDS;
    const seconds = Math.min(Math.max(Math.ceil(asked), 1), MAX_WAIT_SECONDS);
    return code === "busy"
      ? new RenderFailure("wait", null, detail, seconds)
      : unavailable(detail, seconds);
  }
  if (ABOUT_THE_PIECE.has(code)) return refused(detail);
  return code === "failed" ? broken(detail) : misdeployed(detail);
}

function failureOf({ code, message }: Extract<CampaignRenderEvent, { type: "failed" }>) {
  if (code === "stopping") return unavailable(message);
  if (code === "timeout") {
    return new RenderFailure("give_up", ERROR_REASONS.CAMPAIGN_RENDER_TIMEOUT, message);
  }
  return broken(message);
}

/** JSON lines and then the file, as docs/features/campaign-render.md § Protocol describes. */
class Answer {
  private rest: Buffer = Buffer.alloc(0);
  private readonly reader: ReadableStreamDefaultReader<Uint8Array>;

  constructor(
    body: ReadableStream<Uint8Array>,
    private readonly hangUp: AbortController,
  ) {
    this.reader = body.getReader();
  }

  async untilRendered(onProgress: (percent: number) => void): Promise<MadeFile> {
    for (;;) {
      const event = parseEvent(await this.line());
      if (event.type === "failed") throw failureOf(event);
      if (event.type === "rendered") {
        const made = madeFile.safeParse(event.result);
        if (!made.success) throw broken("The render worker described its file in another way");
        return made.data;
      }
      onProgress(Math.min(Math.max(Math.round(event.percent), 0), 100));
    }
  }

  async *file({ bytes, sha256 }: MadeFile): AsyncGenerator<Buffer> {
    const hash = createHash("sha256");
    let missing = bytes;
    while (missing > 0) {
      const chunk = this.rest.length > 0 ? this.rest : await this.read();
      this.rest = Buffer.alloc(0);
      missing -= chunk.length;
      hash.update(chunk);
      yield chunk;
    }
    if (hash.digest("hex") !== sha256) throw broken("The file is not the one announced");
  }

  private async line(): Promise<string> {
    let end = this.rest.indexOf("\n");
    while (end === -1) {
      if (this.rest.length > MAX_LINE_BYTES) throw broken("The answer has a line without end");
      this.rest = Buffer.concat([this.rest, await this.read()]);
      end = this.rest.indexOf("\n");
    }
    const line = this.rest.subarray(0, end).toString();
    this.rest = this.rest.subarray(end + 1);
    return line;
  }

  /** The clock only runs while waiting for the render worker, not while the file is stored. */
  private async read(): Promise<Buffer> {
    const { value, done } = await within(SILENCE_TIMEOUT_MS, this.hangUp, () =>
      this.reader.read(),
    ).catch(() => {
      throw broken("The connection with the render worker was cut");
    });
    if (done) throw broken("The answer ended before the file");
    return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  }
}

function parseEvent(line: string): CampaignRenderEvent {
  try {
    return JSON.parse(line) as CampaignRenderEvent;
  } catch {
    throw broken("The render worker answered something that is not its protocol");
  }
}
