import { createHash } from "node:crypto";
import { type ClientRequest, request } from "node:http";
import { ListMultipartUploadsCommand, ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import type { CampaignAsset } from "@hackos/shared/campaigns";
import sharp from "sharp";
import { expect, vi } from "vitest";
import { config } from "../../src/config.js";
import type { useTestApp } from "../helpers.js";

export const MB = 1024 * 1024;

export const png = (width = 40, height = 30) =>
  sharp({ create: { width, height, channels: 3, background: "#336699" } })
    .png()
    .toBuffer();

const uint32 = (...values: number[]) => {
  const bytes = Buffer.alloc(values.length * 4);
  for (const [index, value] of values.entries()) bytes.writeUInt32BE(value >>> 0, index * 4);
  return bytes;
};

export function box(type: string, ...body: Buffer[]): Buffer {
  const content = Buffer.concat(body);
  return Buffer.concat([uint32(content.length + 8), Buffer.from(type, "latin1"), content]);
}

export const ftyp = (major = "isom", ...compatible: string[]) =>
  box("ftyp", Buffer.from(major), uint32(512), Buffer.from(compatible.join("")));

const UPRIGHT = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000];
const QUARTER_TURN = [0, 0x10000, 0, -0x10000, 0, 0, 0, 0, 0x40000000];

interface VideoOptions {
  durationMs?: number;
  handler?: string;
  isTurned?: boolean;
  isLong?: boolean;
  /** Says where it was taken, as an iPhone does. */
  hasPlace?: boolean;
}

/** The boxes that describe a 640x360 video, laid out as in ISO/IEC 14496-12. */
export function moov(options: VideoOptions = {}): Buffer {
  const {
    durationMs = 2500,
    handler = "vide",
    isTurned = false,
    isLong = false,
    hasPlace = false,
  } = options;
  const version = uint32(isLong ? 0x01000000 : 0);
  const dates = Buffer.alloc(isLong ? 16 : 8);
  const duration = isLong ? uint32(0, durationMs) : uint32(durationMs);
  const mvhd = box("mvhd", version, dates, uint32(1000), duration, Buffer.alloc(80));
  const matrix = uint32(...(isTurned ? QUARTER_TURN : UPRIGHT));
  const size = uint32(640 * 65536, 360 * 65536);
  const track = [version, dates, uint32(1, 0), duration, Buffer.alloc(16), matrix, size];
  const hdlr = box("hdlr", uint32(0, 0), Buffer.from(handler), Buffer.alloc(13));
  const place = hasPlace ? [box("udta", box("\u00a9xyz", Buffer.from("+00.0000+000.0000/")))] : [];
  return box("moov", mvhd, box("trak", box("tkhd", ...track), box("mdia", hdlr)), ...place);
}

export const mp4 = (options?: VideoOptions) =>
  Buffer.concat([ftyp("isom", "mp42"), moov(options), box("mdat", Buffer.alloc(5000, 7))]);

const BOUNDARY = "----hackos-campaign-file";
const TAIL = Buffer.from(`\r\n--${BOUNDARY}--\r\n`);
const partHead = (fileName: string, type: string) =>
  Buffer.from(
    `--${BOUNDARY}\r\nContent-Disposition: form-data; name="file"; filename="${fileName}"\r\nContent-Type: ${type}\r\n\r\n`,
  );
const MULTIPART = { "content-type": `multipart/form-data; boundary=${BOUNDARY}` };

export interface Upload {
  bytes: Buffer;
  fileName?: string;
  type?: string;
  key?: string;
}

const url = (campaignId: number) => `/api/campaigns/${campaignId}/assets`;

export function campaignFiles(getApp: ReturnType<typeof useTestApp>) {
  async function upload(
    headers: Record<string, string>,
    campaignId: number,
    { bytes, fileName = "poster.png", type = "image/png", key }: Upload,
  ) {
    const app = await getApp();
    return app.inject({
      method: "POST",
      url: url(campaignId),
      headers: { ...headers, ...MULTIPART, ...(key ? { "idempotency-key": key } : {}) },
      payload: Buffer.concat([partHead(fileName, type), bytes, TAIL]),
    });
  }

  async function uploaded(
    headers: Record<string, string>,
    campaignId: number,
    file?: Upload,
  ): Promise<CampaignAsset> {
    const res = await upload(headers, campaignId, file ?? { bytes: await png() });
    expect(res.statusCode).toBe(201);
    return res.json();
  }

  /** A real connection, to send a file little by little or cut it halfway. */
  async function openUpload(
    headers: Record<string, string>,
    campaignId: number,
    { size, key }: { size: number; key: string },
  ) {
    const app = await getApp();
    if (!app.server.listening) await app.listen({ host: "127.0.0.1", port: 0 });
    const { port } = app.server.address() as { port: number };
    const head = partHead("clip.mp4", "video/mp4");
    const req = request({
      host: "127.0.0.1",
      port,
      method: "POST",
      path: url(campaignId),
      headers: {
        ...headers,
        ...MULTIPART,
        "idempotency-key": key,
        "content-length": head.length + size + TAIL.length,
      },
    });
    const response = new Promise<{ statusCode: number; json: () => never }>((resolve, reject) => {
      req.on("error", reject);
      req.on("response", async (res) => {
        const body: Buffer[] = [];
        for await (const chunk of res) body.push(chunk);
        const json = () => JSON.parse(Buffer.concat(body).toString()) as never;
        resolve({ statusCode: res.statusCode as number, json });
      });
    });
    await write(req, head);
    return {
      write: (bytes: Buffer) => write(req, bytes),
      cut: () => {
        response.catch(() => undefined);
        req.destroy();
      },
      finish: () => {
        req.end(TAIL);
        return response;
      },
    };
  }

  return { upload, uploaded, openUpload };
}

function write(req: ClientRequest, bytes: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    req.write(bytes, (err) => (err ? reject(err) : resolve()));
  });
}

/** Runs the real request and then answers what `outcome` decides. */
export function interceptStorage(
  command: unknown,
  outcome: (send: () => Promise<unknown>) => unknown,
): { mock: { calls: unknown[][] } } {
  const send = S3Client.prototype.send as (...args: unknown[]) => Promise<unknown>;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  return vi.spyOn(S3Client.prototype, "send").mockImplementation(function (
    this: S3Client,
    ...args: unknown[]
  ) {
    const run = () => send.apply(this, args);
    return (args[0] instanceof (command as typeof S3Client) ? outcome(run) : run()) as never;
  } as never);
}

const s3 = new S3Client({
  region: config.S3_REGION,
  endpoint: config.S3_ENDPOINT,
  forcePathStyle: true,
  credentials: { accessKeyId: config.S3_ACCESS_KEY, secretAccessKey: config.S3_SECRET_KEY },
});

export async function storedKeys(campaignId: number): Promise<string[]> {
  const page = await s3.send(
    new ListObjectsV2Command({ Bucket: config.S3_BUCKET, Prefix: `campaigns/${campaignId}/` }),
  );
  return (page.Contents ?? []).map((object) => object.Key as string);
}

/** MinIO finds unfinished uploads by their exact key or lists them all, never by a prefix. */
export async function unfinishedUploads(campaignId: number, key: string): Promise<number> {
  const operation = createHash("sha256").update(key).digest("hex").slice(0, 32);
  const page = await s3.send(new ListMultipartUploadsCommand({ Bucket: config.S3_BUCKET }));
  const uploads = page.Uploads ?? [];
  return uploads.filter(({ Key }) => Key?.startsWith(`campaigns/${campaignId}/${operation}/`))
    .length;
}
