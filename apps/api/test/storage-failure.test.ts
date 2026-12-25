import { S3Client } from "@aws-sdk/client-s3";
import type { FastifyReply } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useTestApp } from "./helpers.js";

useTestApp();

afterEach(() => {
  vi.restoreAllMocks();
});

const s3Error = (name: string, status: number) =>
  Object.assign(new Error(name), { name, $metadata: { httpStatusCode: status } });

function failStorage(err: unknown) {
  vi.spyOn(S3Client.prototype, "send").mockRejectedValue(err as never);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
}

describe("storage presence checks (H12, H56)", () => {
  it("treats only a missing object as absent", async () => {
    const { getObjectIfPresent, objectExists } = await import("../src/lib/storage.js");
    expect(await objectExists("storage-failure/never-written")).toBe(false);
    expect(await getObjectIfPresent("storage-failure/never-written")).toBeNull();

    failStorage(s3Error("NoSuchKey", 404));
    expect(await objectExists("any")).toBe(false);
    expect(await getObjectIfPresent("any")).toBeNull();
  });

  it.each([
    ["an outage", s3Error("InternalError", 500)],
    ["denied credentials", s3Error("AccessDenied", 403)],
    ["a missing bucket", s3Error("NoSuchBucket", 404)],
    ["a network failure", new Error("connect ECONNREFUSED")],
  ])("answers 503 for %s instead of reporting the object missing", async (_label, err) => {
    const { getObjectIfPresent, objectExists } = await import("../src/lib/storage.js");
    failStorage(err);
    await expect(objectExists("any")).rejects.toMatchObject({ statusCode: 503 });
    await expect(getObjectIfPresent("any")).rejects.toMatchObject({ statusCode: 503 });
  });

  it("sendProfileObject is 404 for a missing object and 503 when storage fails", async () => {
    const { sendProfileObject } = await import("../src/lib/profile-files.js");
    const reply = { header: () => reply, send: () => reply } as unknown as FastifyReply;
    const options = { contentType: "image/png", cacheControl: "private" };

    failStorage(s3Error("NoSuchKey", 404));
    await expect(sendProfileObject(reply, "k", options)).rejects.toMatchObject({
      statusCode: 404,
    });
    vi.restoreAllMocks();

    failStorage(s3Error("InternalError", 500));
    await expect(sendProfileObject(reply, "k", options)).rejects.toMatchObject({
      statusCode: 503,
    });
  });
});

describe("uploads under a row lock (H54, #1817)", () => {
  it("gives up before Postgres would end the idle transaction", async () => {
    const { config } = await import("../src/config.js");
    const { objectExists, putObject } = await import("../src/lib/storage.js");
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort());
    const key = "storage-failure/slow-upload";

    await expect(putObject(key, Buffer.from("x"), "text/plain")).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(timeout.mock.calls[0]?.[0]).toBeLessThan(config.DB_IDLE_IN_TRANSACTION_TIMEOUT_MS);
    vi.restoreAllMocks();
    expect(await objectExists(key)).toBe(false);
  });
});
