import {
  AbortMultipartUploadCommand,
  type CompletedPart,
  CompleteMultipartUploadCommand,
  CopyObjectCommand,
  CreateMultipartUploadCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  type GetObjectCommandOutput,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { config } from "../config.js";
import { ServiceUnavailableError } from "../runtime/errors.js";

/** `forcePathStyle` because MinIO does not serve virtual-host URLs by default (H44). */

const s3 = new S3Client({
  region: config.S3_REGION,
  endpoint: config.S3_ENDPOINT,
  forcePathStyle: true,
  credentials: {
    accessKeyId: config.S3_ACCESS_KEY,
    secretAccessKey: config.S3_SECRET_KEY,
  },
});

export async function assertStorageReachable(timeoutMs = 2_000): Promise<void> {
  await s3.send(new HeadBucketCommand({ Bucket: config.S3_BUCKET }), {
    abortSignal: AbortSignal.timeout(timeoutMs),
  });
}

/** Both ends are included, as in HTTP. */
export interface ByteRange {
  start: number;
  end: number;
}

/**
 * Fetch a PRIVATE object's bytes server-side. Downloads of application uploads
 * are PROXIED through the API rather than presigned, so the owner-or-staff check
 * runs on every request against the caller's session: a copied link grants
 * nothing to anyone who isn't authorized (H12).
 */
export async function getObject(
  key: string,
  range?: ByteRange,
  abortSignal?: AbortSignal,
): Promise<GetObjectCommandOutput> {
  const Range = range && `bytes=${range.start}-${range.end}`;
  const command = new GetObjectCommand({ Bucket: config.S3_BUCKET, Key: key, Range });
  return s3.send(command, { abortSignal });
}

function isObjectMissing(err: unknown): boolean {
  const { name, $metadata } = (err ?? {}) as {
    name?: string;
    $metadata?: { httpStatusCode?: number };
  };
  if (name === "NoSuchBucket") return false;
  return name === "NoSuchKey" || name === "NotFound" || $metadata?.httpStatusCode === 404;
}

function storageUnavailable(err: unknown): ServiceUnavailableError {
  console.error("[storage] object storage request failed", err);
  return new ServiceUnavailableError("File storage is unavailable, try again");
}

export async function getObjectIfPresent(
  key: string,
  range?: ByteRange,
): Promise<GetObjectCommandOutput | null> {
  try {
    return await getObject(key, range);
  } catch (err) {
    if (isObjectMissing(err)) return null;
    throw storageUnavailable(err);
  }
}

/**
 * Cheap existence check (metadata only, no body), used to pre-flight a batch
 * of keys before committing to a streamed response, where a failure can no
 * longer become a clean HTTP error once headers are sent (H56 bulk export).
 * Only a missing object is `false`; a storage failure throws 503.
 */
export async function objectExists(key: string): Promise<boolean> {
  try {
    await s3.send(new HeadObjectCommand({ Bucket: config.S3_BUCKET, Key: key }));
    return true;
  } catch (err) {
    if (isObjectMissing(err)) return false;
    throw storageUnavailable(err);
  }
}

/**
 * For clients that cannot reach the object store directly (private MinIO behind
 * the app network). `publicUrl` governs where it is served from, so S3_PUBLIC_URL
 * must be browser-reachable.
 */
/**
 * Uploads run under the owner's row lock so account removal cannot miss the object (H54). The limit
 * is below DB_IDLE_IN_TRANSACTION_TIMEOUT_MS: otherwise Postgres would drop the lock first and the
 * upload could land after the removal's cleanup (#1817).
 */
const PUT_TIMEOUT_MS = 20_000;

export async function putObject(
  key: string,
  body: Uint8Array | Buffer,
  contentType: string,
): Promise<string> {
  await s3.send(
    new PutObjectCommand({
      Bucket: config.S3_BUCKET,
      Key: key,
      Body: body,
      ContentType: contentType,
    }),
    { abortSignal: AbortSignal.timeout(PUT_TIMEOUT_MS) },
  );
  return publicUrl(key);
}

/** S3 refuses parts under 5 MB, except the last one. */
const PART_BYTES = 8 * 1024 * 1024;

async function* inParts(chunks: AsyncIterable<Buffer>): AsyncGenerator<Buffer> {
  let pending: Buffer[] = [];
  let size = 0;
  for await (const chunk of chunks) {
    pending.push(chunk);
    size += chunk.length;
    if (size < PART_BYTES) continue;
    yield Buffer.concat(pending);
    pending = [];
    size = 0;
  }
  if (size > 0) yield Buffer.concat(pending);
}

/** Bytes the store already has, but no object yet: nothing can read them until `publish`. */
export interface StagedObject {
  publish(): Promise<void>;
  discard(): Promise<void>;
}

/**
 * Sends a file of any size holding one part in memory. An error from `chunks` stops the upload and
 * is rethrown, so whoever produces them can refuse the file halfway (#1420).
 */
export async function stageObject(
  key: string,
  contentType: string,
  chunks: AsyncIterable<Buffer>,
): Promise<StagedObject> {
  const target = { Bucket: config.S3_BUCKET, Key: key };
  const abortSignal = () => AbortSignal.timeout(PUT_TIMEOUT_MS);
  const orUnavailable = (err: unknown): never => {
    throw storageUnavailable(err);
  };
  const { UploadId } = await s3
    .send(new CreateMultipartUploadCommand({ ...target, ContentType: contentType }), {
      abortSignal: abortSignal(),
    })
    .catch(orUnavailable);
  const upload = { ...target, UploadId };
  const Parts: CompletedPart[] = [];

  const discard = async () => {
    try {
      await s3.send(new AbortMultipartUploadCommand(upload), { abortSignal: abortSignal() });
    } catch (err) {
      // The caller is already failing for another reason, which must not be hidden.
      if (!isObjectMissing(err)) {
        console.error("[storage] could not discard an unfinished upload", err);
      }
    }
  };
  const publish = async () => {
    await s3
      .send(new CompleteMultipartUploadCommand({ ...upload, MultipartUpload: { Parts } }), {
        abortSignal: abortSignal(),
      })
      .catch(orUnavailable);
  };

  try {
    for await (const Body of inParts(chunks)) {
      const PartNumber = Parts.length + 1;
      const { ETag, ChecksumCRC32 } = await s3
        .send(new UploadPartCommand({ ...upload, PartNumber, Body }), {
          abortSignal: abortSignal(),
        })
        .catch(orUnavailable);
      Parts.push({ PartNumber, ETag, ChecksumCRC32 });
    }
  } catch (err) {
    await discard();
    throw err;
  }
  return { publish, discard };
}

/**
 * Delete private objects belonging to one data subject. The caller must pass
 * a complete, server-constructed prefix (never a request-provided path).
 * S3 has no portable recursive delete operation, so list pages are deleted in
 * batches of at most 1,000 objects. A failure is propagated deliberately: the
 * H54 lifecycle remains `removal_pending` until storage cleanup can be retried.
 */
export async function deletePrefix(prefix: string): Promise<void> {
  let continuationToken: string | undefined;
  do {
    const page = await s3.send(
      new ListObjectsV2Command({
        Bucket: config.S3_BUCKET,
        Prefix: prefix,
        ContinuationToken: continuationToken,
      }),
    );
    const keys = (page.Contents ?? [])
      .map((object) => object.Key)
      .filter((key): key is string => typeof key === "string" && key.length > 0);
    await deleteKeys(keys);
    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuationToken);
}

async function deleteKeys(keys: string[]): Promise<void> {
  for (let offset = 0; offset < keys.length; offset += 1_000) {
    const batch = keys.slice(offset, offset + 1_000);
    if (batch.length === 0) continue;
    const result = await s3.send(
      new DeleteObjectsCommand({
        Bucket: config.S3_BUCKET,
        Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
      }),
    );
    if ((result.Errors?.length ?? 0) > 0) {
      throw new Error(`Object storage rejected ${result.Errors?.length} object deletions`);
    }
  }
}

/**
 * Remove legacy/orphaned application uploads for one subject. Older clients
 * could upload before a response row existed, so response-derived prefixes
 * alone are not a complete deletion proof. The list is broad only at the
 * object-store read boundary; deletion is restricted to the exact user-id
 * path segment and never accepts a request-provided prefix.
 */
export async function deleteSubjectUploadObjects(userId: number): Promise<void> {
  const subjectPrefix = new RegExp(`^uploads/[^/]+/${userId}/`);
  let continuationToken: string | undefined;
  do {
    const page = await s3.send(
      new ListObjectsV2Command({
        Bucket: config.S3_BUCKET,
        Prefix: "uploads/",
        ContinuationToken: continuationToken,
      }),
    );
    const keys = (page.Contents ?? [])
      .map((object) => object.Key)
      .filter((key): key is string => typeof key === "string" && subjectPrefix.test(key));
    await deleteKeys(keys);
    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuationToken);
}

/** Inside the store, without passing through here. */
export async function copyObject(from: string, to: string): Promise<void> {
  const { S3_BUCKET: Bucket } = config;
  const CopySource = encodeURI(`${Bucket}/${from}`);
  try {
    await s3.send(new CopyObjectCommand({ Bucket, Key: to, CopySource }), {
      abortSignal: AbortSignal.timeout(PUT_TIMEOUT_MS),
    });
  } catch (err) {
    throw storageUnavailable(err);
  }
}

/** A missing object is not an error in S3. */
export async function deleteObject(key: string): Promise<void> {
  try {
    await deleteKeys([key]);
  } catch (err) {
    throw storageUnavailable(err);
  }
}

const publicBase = () =>
  `${(config.S3_PUBLIC_URL ?? `${config.S3_ENDPOINT}/${config.S3_BUCKET}`).replace(/\/$/, "")}/`;

const publicUrl = (key: string): string => `${publicBase()}${key}`;

/** The key of an address `putObject` gave; null for one of anywhere else. */
export const storageKeyOf = (url: string): string | null =>
  url.startsWith(publicBase()) ? url.slice(publicBase().length) : null;
