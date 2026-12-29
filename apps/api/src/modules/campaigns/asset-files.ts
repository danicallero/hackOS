import { createHash, type Hash, randomUUID } from "node:crypto";
import type { Readable } from "node:stream";
import type { MultipartFile } from "@fastify/multipart";
import { CAMPAIGN_VIDEO_MAX_MB, type CampaignAsset } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { FastifyReply, FastifyRequest } from "fastify";
import { contentDisposition } from "../../lib/http-headers.js";
import { withoutMetadata } from "../../lib/image-metadata.js";
import { isMp4, Mp4Reader } from "../../lib/mp4.js";
import {
  campaignFilesPrefix,
  safeFileStem,
  sniffPhoto,
  UPLOAD_MAX_BYTES,
  uploadOperation,
} from "../../lib/profile-files.js";
import {
  type ByteRange,
  getObjectIfPresent,
  type StagedObject,
  stageObject,
} from "../../lib/storage.js";
import {
  BadRequestError,
  FileTooLargeError,
  NotFoundError,
  ServiceUnavailableError,
} from "../../runtime/errors.js";

const VIDEO_MAX_BYTES = CAMPAIGN_VIDEO_MAX_MB * 1024 * 1024;
/** Enough for the whole `ftyp` box of an MP4. */
const HEAD_BYTES = 4096;

export type FileFacts = Pick<
  CampaignAsset,
  "kind" | "mimeType" | "width" | "height" | "durationMs" | "sizeBytes" | "sha256" | "fileName"
> & {
  /** H54: false only when the file was cleaned or looked into. */
  mayCarryLocation: boolean;
};

/** A file received and checked. No object exists until `staged.publish`. */
export interface ReceivedFile {
  facts: FileFacts;
  /** What the addresses of a request and its retries share. */
  retryPrefix: string;
  storageKey: string;
  staged: StagedObject;
}

function unsupported(): BadRequestError {
  return new BadRequestError("The file is not a readable PNG, JPEG, WebP or MP4", {
    code: ERROR_REASONS.CAMPAIGN_ASSET_UNSUPPORTED,
  });
}

/** A 503 frees the Idempotency-Key, so the same upload can be tried again. */
async function* readingFrom(file: MultipartFile): AsyncGenerator<Buffer> {
  try {
    yield* file.file as AsyncIterable<Buffer>;
  } catch {
    throw new ServiceUnavailableError("The upload was interrupted, try again");
  }
}

async function takeHead(chunks: AsyncGenerator<Buffer>): Promise<Buffer> {
  const taken: Buffer[] = [];
  let size = 0;
  while (size < HEAD_BYTES) {
    const { value, done } = await chunks.next();
    if (done) break;
    taken.push(value);
    size += value.length;
  }
  return Buffer.concat(taken);
}

async function* upTo(
  maxBytes: number,
  head: Buffer,
  rest: AsyncIterable<Buffer>,
): AsyncGenerator<Buffer> {
  let received = 0;
  const count = (chunk: Buffer) => {
    received += chunk.length;
    if (received > maxBytes) throw new FileTooLargeError(maxBytes);
    return chunk;
  };
  yield count(head);
  for await (const chunk of rest) yield count(chunk);
}

/** Of the stored bytes, which are not the received ones when an image is cleaned. */
interface Measured {
  sizeBytes: number;
  hash: Hash;
}

async function* measuring(
  chunks: AsyncIterable<Buffer>,
  measured: Measured,
): AsyncGenerator<Buffer> {
  for await (const chunk of chunks) {
    measured.sizeBytes += chunk.length;
    measured.hash.update(chunk);
    yield chunk;
  }
}

type Contents = Pick<FileFacts, "width" | "height" | "durationMs" | "mayCarryLocation">;
type Stage = (chunks: AsyncIterable<Buffer>) => Promise<StagedObject>;
type Receive = (
  chunks: AsyncIterable<Buffer>,
  stage: Stage,
) => Promise<{ contents: Contents; staged: StagedObject }>;

const receiveImage: Receive = async (chunks, stage) => {
  const parts: Buffer[] = [];
  for await (const chunk of chunks) parts.push(chunk);
  const { bytes, width, height } = await withoutMetadata(Buffer.concat(parts)).catch(() => {
    throw unsupported();
  });
  async function* whole() {
    yield bytes;
  }
  const contents = { width, height, durationMs: null, mayCarryLocation: false };
  return { contents, staged: await stage(whole()) };
};

const receiveVideo: Receive = async (chunks, stage) => {
  const reader = new Mp4Reader();
  async function* read() {
    for await (const chunk of chunks) {
      reader.push(chunk);
      yield chunk;
    }
  }
  const staged = await stage(read());
  const contents = reader.finish();
  if (!contents) {
    await staged.discard();
    throw unsupported();
  }
  const mayCarryLocation = reader.namesAPlace();
  return { contents: { ...contents, mayCarryLocation }, staged };
};

interface FileType {
  kind: CampaignAsset["kind"];
  mimeType: string;
  extension: string;
  maxBytes: number;
  receive: Receive;
}

/** The name and the type the browser sends are not trusted. */
function typeOf(head: Buffer): FileType {
  if (isMp4(head)) {
    return {
      kind: "video",
      mimeType: "video/mp4",
      extension: "mp4",
      maxBytes: VIDEO_MAX_BYTES,
      receive: receiveVideo,
    };
  }
  const image = sniffPhoto(head);
  if (!image) throw unsupported();
  return {
    kind: "image",
    mimeType: image.contentType,
    extension: image.ext,
    maxBytes: UPLOAD_MAX_BYTES,
    receive: receiveImage,
  };
}

async function receive(file: MultipartFile, retryPrefix: string): Promise<ReceivedFile> {
  // A retry beside its first request must not complete or discard the same object.
  const storageKey = `${retryPrefix}${randomUUID()}`;
  const rest = readingFrom(file);
  const head = await takeHead(rest);
  const { kind, mimeType, extension, maxBytes, receive: receiveContents } = typeOf(head);
  const measured: Measured = { sizeBytes: 0, hash: createHash("sha256") };
  const { contents, staged } = await receiveContents(upTo(maxBytes, head, rest), (chunks) =>
    stageObject(storageKey, mimeType, measuring(chunks, measured)),
  );
  const stem = safeFileStem(file.filename ?? "", /\.[a-z][a-z0-9]{0,4}$/i) || kind;
  return {
    retryPrefix,
    storageKey,
    staged,
    facts: {
      kind,
      mimeType,
      ...contents,
      sizeBytes: measured.sizeBytes,
      sha256: measured.hash.digest("hex"),
      fileName: `${stem}.${extension}`,
    },
  };
}

export async function receiveCampaignFile(
  req: FastifyRequest,
  campaignId: number,
): Promise<ReceivedFile> {
  const file = await req.file({
    // One byte more than the limit, so a file over it is told from one that fits exactly.
    limits: { fileSize: VIDEO_MAX_BYTES + 1, files: 1 },
    throwFileSizeLimit: false,
  });
  if (!file) throw new BadRequestError("No file uploaded");
  try {
    return await receive(file, `${campaignFilesPrefix(campaignId)}${uploadOperation(req)}/`);
  } catch (err) {
    // A browser reads the answer only after sending the whole file, so the rest is thrown away.
    req.raw.unpipe();
    req.raw.resume();
    throw err;
  }
}

/** One range, for seeking in a video. Anything else gets the whole file, as HTTP allows. */
export function requestedRange(header: string | undefined, size: number): ByteRange | null {
  const [, first, last] = /^bytes=(\d*)-(\d*)$/.exec(header ?? "") ?? [];
  if (!first && !last) return null;
  const start = first ? Number(first) : Math.max(size - Number(last), 0);
  const end = first && last ? Math.min(Number(last), size - 1) : size - 1;
  return start <= end ? { start, end } : null;
}

/**
 * `attachment` still shows in `<img>` and `<video>`, but opening the address downloads it. With
 * `nosniff` and the sandbox, a file never runs as a page of this origin.
 */
export async function sendCampaignFile(
  req: FastifyRequest,
  reply: FastifyReply,
  file: { storageKey: string; asset: CampaignAsset },
): Promise<FastifyReply> {
  const { mimeType, fileName, sizeBytes } = file.asset;
  const range = requestedRange(req.headers.range, sizeBytes);
  const object = await getObjectIfPresent(file.storageKey, range ?? undefined);
  if (!object?.Body) {
    throw new NotFoundError("File not found", { code: ERROR_REASONS.CAMPAIGN_ASSET_NOT_FOUND });
  }
  reply
    .header("content-type", mimeType)
    .header("content-length", String(range ? range.end - range.start + 1 : sizeBytes))
    .header("content-disposition", contentDisposition(fileName))
    .header("accept-ranges", "bytes")
    .header("cache-control", "private, no-store")
    .header("x-content-type-options", "nosniff")
    .header("content-security-policy", "default-src 'none'; sandbox");
  if (range) {
    reply.code(206).header("content-range", `bytes ${range.start}-${range.end}/${sizeBytes}`);
  }
  return reply.send(object.Body as Readable);
}
