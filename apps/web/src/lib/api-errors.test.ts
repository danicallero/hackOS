import { afterEach, describe, expect, it, vi } from "vitest";

const saveBlob = vi.hoisted(() => vi.fn());
vi.mock("./download", () => ({ saveBlob }));

import { ApiError, api, apiDownload, apiFileError, apiUpload, parseExportFailures } from "./api";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function respondWith(body: BodyInit | null, init: ResponseInit) {
  const fetcher = vi.fn(async () => new Response(body, init));
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

const envelope = JSON.stringify({ error: { code: "forbidden_thing", message: "No." } });

describe("one error path for JSON, upload and download", () => {
  it("raises the same ApiError, with Retry-After, from every transport", async () => {
    const headers = { "retry-after": "7" };
    for (const call of [
      () => api.post("/api/x", {}),
      () => apiUpload("/api/x", new FormData()),
      () => apiDownload("/api/x", "x.csv"),
    ]) {
      respondWith(envelope, { status: 429, headers });
      await expect(call()).rejects.toMatchObject({
        status: 429,
        code: "forbidden_thing",
        message: "No.",
        retryAfter: 7,
      });
    }
  });

  it("keeps the code and message of a Better Auth error, which has no envelope", async () => {
    respondWith(JSON.stringify({ code: "SESSION_NOT_FRESH", message: "Session is not fresh" }), {
      status: 403,
    });
    await expect(api.get("/api/auth/list-sessions")).rejects.toMatchObject({
      status: 403,
      code: "SESSION_NOT_FRESH",
      message: "Session is not fresh",
    });
  });

  it("still raises an ApiError when a proxy answers with an HTML page", async () => {
    respondWith("<html>bad gateway</html>", { status: 502, statusText: "Bad Gateway" });
    await expect(apiUpload("/api/x", new FormData())).rejects.toBeInstanceOf(ApiError);
  });
});

describe("apiDownload", () => {
  it("POSTs a JSON body with an idempotency key, saves the file and returns the headers", async () => {
    const fetcher = respondWith("zip", {
      status: 200,
      headers: {
        "content-disposition": 'attachment; filename="server-name.zip"',
        "x-export-file-failures": JSON.stringify({ total: 2, items: [] }),
      },
    });

    const headers = await apiDownload("/api/exports/a.zip", "fallback.zip", {
      method: "POST",
      body: { ids: [1] },
    });

    const [, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify({ ids: [1] }));
    expect(new Headers(init.headers).get("Idempotency-Key")).toBeTruthy();
    expect(saveBlob).toHaveBeenCalledOnce();
    expect(saveBlob.mock.calls[0]?.[1]).toBe("server-name.zip");
    expect(parseExportFailures<{ total: number }>(headers)).toEqual({ total: 2, items: [] });
  });
});

describe("a large transfer", () => {
  it("counts the bytes of a download and keeps the accents of its name", async () => {
    saveBlob.mockClear();
    respondWith("12345", {
      headers: {
        "content-disposition":
          "attachment; filename=\"Cancion.mp4\"; filename*=UTF-8''Canci%C3%B3n.mp4",
      },
    });
    const onProgress = vi.fn();
    await apiDownload("/api/x", "x.mp4", { onProgress });
    expect(onProgress).toHaveBeenLastCalledWith(5);
    const [blob, name] = saveBlob.mock.calls[0] as [Blob, string];
    expect([await blob.text(), name]).toEqual(["12345", "Canción.mp4"]);
  });

  it("saves nothing when a download is canceled", async () => {
    saveBlob.mockClear();
    const canceled = new AbortController();
    respondWith("12345", {});
    const download = apiDownload("/api/x", "x.mp4", {
      signal: canceled.signal,
      onProgress: () => canceled.abort(),
    });
    await expect(download).rejects.toMatchObject({ name: "AbortError" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(saveBlob).not.toHaveBeenCalled();
  });
});

describe("an upload that reports its progress", () => {
  class Request {
    static last: Request;
    static answer: { status: number; body: string } | null;
    upload: { onprogress?: (event: { loaded: number }) => void } = {};
    onload = () => {};
    onerror = () => {};
    status = 0;
    statusText = "";
    responseText = "";
    withCredentials = false;
    headers = new Headers();
    open = vi.fn();
    abort = vi.fn();
    setRequestHeader(name: string, value: string) {
      this.headers.set(name, value);
    }
    getResponseHeader() {
      return "7";
    }
    send() {
      Request.last = this;
      this.upload.onprogress?.({ loaded: 3 });
      if (!Request.answer) return;
      this.status = Request.answer.status;
      this.responseText = Request.answer.body;
      this.onload();
    }
  }
  const send = (answer: typeof Request.answer, signal?: AbortSignal) => {
    vi.stubGlobal("XMLHttpRequest", Request);
    Request.answer = answer;
    const body = new FormData();
    body.append("file", new File(["abc"], "a.png", { lastModified: 1 }));
    const onProgress = vi.fn();
    return { onProgress, result: apiUpload("/api/files", body, { onProgress, signal }) };
  };

  it("sends the session and answers like any other upload", async () => {
    const { result, onProgress } = send({ status: 201, body: '{"id":1}' });
    await expect(result).resolves.toEqual({ id: 1 });
    expect(onProgress).toHaveBeenCalledWith(3);
    expect(Request.last.withCredentials).toBe(true);
    await expect(send({ status: 429, body: envelope }).result).rejects.toMatchObject({
      ...{ status: 429, code: "forbidden_thing", retryAfter: 7 },
    });
  });

  it("stops sending when it is canceled, and the next try repeats the key", async () => {
    const canceled = new AbortController();
    const { result } = send(null, canceled.signal);
    const refused = expect(result).rejects.toMatchObject({ name: "AbortError" });
    const first = Request.last;
    canceled.abort();
    await refused;
    expect(first.abort).toHaveBeenCalled();

    const { result: dropped } = send(null);
    Request.last.onerror();
    await expect(dropped).rejects.toBeInstanceOf(TypeError);
    const key = first.headers.get("Idempotency-Key");
    expect(key).toBeTruthy();
    expect(Request.last.headers.get("Idempotency-Key")).toBe(key);
  });
});

describe("apiFileError", () => {
  it("tells why a file cannot be read, without reading one that can", async () => {
    respondWith(envelope, { status: 409 });
    expect(await apiFileError("/api/file")).toMatchObject({ status: 409, code: "forbidden_thing" });
    const cancel = vi.fn();
    respondWith(new ReadableStream({ cancel }), {});
    expect(await apiFileError("/api/file")).toBeUndefined();
    expect(cancel).toHaveBeenCalled();
  });
});

describe("parseExportFailures", () => {
  it("ignores a missing, malformed or empty report", () => {
    expect(parseExportFailures(new Headers())).toBeNull();
    expect(parseExportFailures(new Headers({ "x-export-file-failures": "{oops" }))).toBeNull();
    expect(
      parseExportFailures(new Headers({ "x-export-file-failures": '{"total":0}' })),
    ).toBeNull();
  });
});
