import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { type IncomingMessage, request as sendRequest } from "node:http";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type BrandSlot, brandSlot } from "@hackos/shared/brand";
import {
  CAMPAIGN_RENDER_IMAGE_MAX_BYTES,
  CAMPAIGN_RENDER_JOB_MAX_BYTES,
  type CampaignPiecePreview,
} from "@hackos/shared/campaign-render";
import { campaignBrandSlots } from "@hackos/shared/campaign-template-brand";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import { type BrandLibrary, findWorkspaceRoot } from "../src/brand/library.js";
import { type EngineJob, EngineStoppedError } from "../src/engine.js";
import { runProcess } from "../src/run-process.js";
import { TEMPLATES } from "../src/templates/index.js";
import { readWorkerConfig } from "../src/worker/config.js";
import { type RenderWorker, startRenderWorker, type WorkerOptions } from "../src/worker/server.js";
import { isAlive } from "./fixtures/is-alive.js";
import { blank } from "./stand-in-art.js";
import { eventually } from "./wait.js";
import { firstEvent, readAnswer, readRefusal } from "./worker-caller.js";

const SECRET = "a-made-up-secret-of-32-characters";
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const FAKE_PROCESS = new URL("./fixtures/process-with-child.mjs", import.meta.url).pathname;

const request = {
  template: "sample",
  format: "square",
  locale: "gl",
  output: "png",
  fields: { title: "Inscricións abertas" },
};
const sponsor = {
  ...request,
  template: "sponsor",
  fields: { headline: "Ola", sponsor: "Nimbora" },
};

/** Nothing to look for on disk, so readiness depends only on what each test does. */
const brand = {
  id: "stand-in",
  logos: {},
  characters: {},
  illustrations: {},
  sequences: {},
  partners: {},
  mark: { source: { from: "repo", path: "mark.png" }, width: 1, height: 1 },
  fonts: {
    display: { family: "Arvo", files: [] },
    text: { family: "Inter", files: [] },
    heavy: { family: "Inter", files: [] },
  },
} as unknown as BrandLibrary;

type Render = (job: EngineJob, signal: AbortSignal) => Promise<void>;

const draw: Render = ({ outPath }) => writeFile(outPath, "a drawn piece");

/** Runs until it is stopped, as a render with its own child process does. */
const drawForever: Render = async (_, signal) => {
  const { survivors } = await runProcess(process.execPath, [FAKE_PROCESS, join(dir, "pids")], {
    signal,
  });
  throw new EngineStoppedError("HyperFrames did not finish in time (render)", survivors);
};

let dir: string;
let worker: RenderWorker;
/** What the engine does from the first render after the self-check. */
let play: Render;
const log = vi.fn();
const onStuck = vi.fn();

async function start(options: Partial<WorkerOptions> = {}, check: Render = draw) {
  play = check;
  worker = await startRenderWorker({
    secret: SECRET,
    port: 0,
    engine: { name: "stand-in", version: "1", render: (job, signal) => play(job, signal) },
    brand,
    repo: dir,
    timeoutMs: 20_000,
    workDir: join(dir, "work"),
    log,
    onStuck,
    ...options,
  });
}

/** With the templates' own drawings, which the pieces below use. */
const real = { brand: HACKUDC_2027, repo: findWorkspaceRoot(import.meta.dirname) };

/** The edition's files a piece is drawn with. */
const brandOf = (template: string) =>
  Object.fromEntries(
    campaignBrandSlots(template, { format: "square", fields: {}, images: [] }).map((slot) => [
      slot,
      Buffer.from(blank(brandSlot(slot) as BrandSlot)).toString("base64"),
    ]),
  );

const at = (path: string) => `http://127.0.0.1:${worker.port}${path}`;

const readiness = async () => {
  const response = await fetch(at("/readyz"));
  return { status: response.status, ...((await response.json()) as { problems: string[] }) };
};

const untilReady = () => eventually(async () => expect((await readiness()).status).toBe(200));

const post = (body: unknown, init: RequestInit = {}, path = "/renders") =>
  fetch(at(path), {
    method: "POST",
    headers: { Authorization: `Bearer ${SECRET}` },
    body: typeof body === "string" ? body : JSON.stringify(body),
    ...init,
  });

const leftovers = () => readdir(join(dir, "work"));

const pids = async () => JSON.parse(await readFile(join(dir, "pids"), "utf8")) as number[];

const started = () => vi.waitFor(() => expect(existsSync(join(dir, "pids"))).toBe(true), 5000);

async function expectNothingLeft() {
  await vi.waitFor(async () => expect(await leftovers()).toEqual([]), 8000);
  expect((await pids()).filter(isAlive)).toEqual([]);
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "hackos-worker-test-"));
  await mkdir(join(dir, "work"));
  await writeFile(join(dir, "mark.png"), PNG);
});
afterEach(async () => {
  await worker?.close();
  vi.clearAllMocks();
  await rm(dir, { recursive: true, force: true });
});

describe("a render", () => {
  it("answers with progress, the result and the bytes of the file, and keeps nothing", async () => {
    await start();
    await untilReady();
    play = async (job, signal) => {
      job.onProgress?.(41.7);
      await draw(job, signal);
    };
    const response = await post({ request });
    expect(response.status).toBe(200);
    const { events, file } = await readAnswer(response);
    expect(events.map((event) => ("percent" in event ? event.percent : event.type))).toEqual([
      0,
      41,
      "rendered",
    ]);
    const { result } = events.find((event) => event.type === "rendered") ?? {};
    expect(file.toString()).toBe("a drawn piece");
    expect(result).toMatchObject({ request, bytes: file.length, brand: "stand-in" });
    expect(result).not.toHaveProperty("path");
    expect(await leftovers()).toEqual([]);
  });

  it("is free for the next one as soon as an answer ends", async () => {
    await start();
    await untilReady();
    for (let turn = 0; turn < 5; turn += 1) {
      expect((await readAnswer(await post({ request }))).events.at(-1)?.type).toBe("rendered");
    }
  });

  it("repeats its progress while nothing changes", async () => {
    await start({ heartbeatMs: 20 });
    await untilReady();
    play = async (job, signal) => {
      await new Promise((resolve) => setTimeout(resolve, 200));
      await draw(job, signal);
    };
    const { events } = await readAnswer(await post({ request }));
    expect(events.length).toBeGreaterThan(3);
  });

  it("writes the files it was sent where the template reads them", async () => {
    await start(real);
    await untilReady();
    const seen: string[] = [];
    play = async (job, signal) => {
      seen.push(...(await readdir(join(job.projectDir, "assets"))));
      await draw(job, signal);
    };
    const images = { logo: PNG.toString("base64") };
    const { events } = await readAnswer(
      await post({ request: sponsor, images, brand: brandOf("sponsor") }),
    );
    expect(events.at(-1)?.type).toBe("rendered");
    expect(seen.some((name) => name.endsWith("logo.png"))).toBe(true);
    expect(seen.some((name) => name.endsWith("horizontal-cream.svg"))).toBe(true);
  });

  it("names the files of the brand it was not sent", async () => {
    await start(real);
    await untilReady();
    const { "logos.horizontal-cream": _logo, ...brand } = brandOf("sponsor");
    const images = { logo: PNG.toString("base64") };
    expect(await readRefusal(await post({ request: sponsor, images, brand }))).toMatchObject({
      ...{ status: 422, code: "invalid_request", parts: { brand: ["logos.horizontal-cream"] } },
    });
  });

  it("logs what it did without the text of the piece", async () => {
    await start();
    await untilReady();
    await readAnswer(await post({ request }));
    expect(log).toHaveBeenLastCalledWith(
      "render",
      expect.objectContaining({ template: "sample", outcome: "rendered" }),
    );
    expect(JSON.stringify(log.mock.calls)).not.toContain("Inscricións");
  });
});

describe("what it refuses", () => {
  beforeEach(async () => {
    await start();
    await untilReady();
  });

  it.each([
    ["no secret", {}],
    ["another secret", { Authorization: `Bearer ${SECRET}x` }],
    ["the secret without its scheme", { Authorization: SECRET }],
  ])("%s", async (_, headers) => {
    const refusal = await readRefusal(await post({ request }, { headers }));
    expect(refusal).toMatchObject({ status: 401, code: "unauthorized" });
  });

  it.each([
    ["a body that is not JSON", "{", 400, { code: "bad_request" }],
    ["an unknown template", { request: { ...request, template: "none" } }, 422, {}],
    [
      "a field that is too long",
      { request: { ...request, fields: { title: "a".repeat(501) } } },
      422,
      { parts: { fields: ["title"], images: [] } },
    ],
    [
      "a missing field",
      { request: { ...request, fields: {} } },
      422,
      { parts: { fields: ["title"] } },
    ],
    ["a path instead of an image", { request: sponsor, images: { logo: "/etc/passwd" } }, 422, {}],
    [
      "an image over its cap",
      { request, images: { logo: "A".repeat(CAMPAIGN_RENDER_IMAGE_MAX_BYTES * 1.4) } },
      422,
      { parts: { fields: [], images: ["logo"] } },
    ],
    ["a brand file for no slot", { request, brand: { "../logo": "" } }, 422, {}],
    ["an image name that is a path", { request, images: { "../logo": "" } }, 422, {}],
    ["an image the template does not take", { request, images: { logo: "" } }, 422, {}],
    ["keys nobody knows", { request, outPath: "/tmp/x.png" }, 422, {}],
  ])("%s", async (_, body, status, expected) => {
    const refusal = await readRefusal(await post(body));
    expect(refusal).toMatchObject({
      status,
      retryAfter: null,
      ...(status === 422 && { code: "invalid_request" }),
      ...expected,
    });
    expect(await leftovers()).toEqual([]);
  });

  it("an image that would take gigabytes once open", async () => {
    const bomb = Buffer.from(PNG);
    bomb.writeUInt32BE(40_000, 16);
    bomb.writeUInt32BE(40_000, 20);
    const images = { logo: bomb.toString("base64") };
    const refusal = await readRefusal(await post({ request: sponsor, images }));
    expect(refusal).toMatchObject({ code: "invalid_request", parts: { images: ["logo"] } });
  });

  it("a body over its cap, and any other address", async () => {
    const huge = await readRefusal(await post("a".repeat(CAMPAIGN_RENDER_JOB_MAX_BYTES + 1)));
    expect(huge).toMatchObject({ status: 413, code: "too_large" });
    expect((await fetch(at("/renders"))).status).toBe(404);
  });
});

describe("one render at a time", () => {
  it("answers busy, with when to come back, even to a large body", async () => {
    await start();
    await untilReady();
    play = drawForever;
    const caller = new AbortController();
    const first = await post({ request }, { signal: caller.signal });
    await firstEvent(first);
    const images = { a: "A".repeat(5_000_000), b: "A".repeat(5_000_000) };
    const refusal = await readRefusal(await post({ request, images }));
    expect(refusal).toMatchObject({ status: 503, code: "busy", retryAfter: "5" });
    expect((await readiness()).status).toBe(200);
    await started();
    caller.abort();
    await expectNothingLeft();
  });
});

describe("a caller that leaves", () => {
  it("stops the render with every process and file of it, and the next one runs", async () => {
    await start();
    await untilReady();
    play = drawForever;
    const caller = new AbortController();
    await firstEvent(await post({ request }, { signal: caller.signal }));
    await started();
    expect((await pids()).every(isAlive)).toBe(true);
    caller.abort();
    await expectNothingLeft();
    expect(log).toHaveBeenLastCalledWith(
      "render",
      expect.objectContaining({ outcome: "canceled" }),
    );
    play = draw;
    expect((await readAnswer(await post({ request }))).events.at(-1)?.type).toBe("rendered");
  });

  it("frees the worker when it leaves in the middle of its upload", async () => {
    await start();
    await untilReady();
    const socket = connect(worker.port, "127.0.0.1");
    socket.write(
      `POST /renders HTTP/1.1\r\nHost: a\r\nAuthorization: Bearer ${SECRET}\r\nContent-Length: 900\r\n\r\n{"req`,
    );
    await eventually(async () => expect(await leftovers()).toHaveLength(1));
    socket.destroy();
    await eventually(async () => expect(await leftovers()).toEqual([]));
    expect((await post({ request })).status).toBe(200);
  });
});

describe("a render that goes wrong", () => {
  it("says it ran out of time", async () => {
    await start({ timeoutMs: 4000 });
    await untilReady();
    play = drawForever;
    const { events, file } = await readAnswer(await post({ request }));
    expect(events.at(-1)).toMatchObject({ type: "failed", code: "timeout" });
    expect(file).toHaveLength(0);
    await expectNothingLeft();
    expect(onStuck).not.toHaveBeenCalled();
  });

  it("says why the engine failed", async () => {
    await start();
    await untilReady();
    play = () => Promise.reject(new Error("Chrome crashed"));
    const { events } = await readAnswer(await post({ request }));
    expect(events.at(-1)).toEqual({ type: "failed", code: "failed", message: "Chrome crashed" });
  });

  it("asks to be started again when a process cannot be killed", async () => {
    await start({ timeoutMs: 200 });
    await untilReady();
    play = (_, signal) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(new EngineStoppedError("stuck", [7])));
      });
    await readAnswer(await post({ request }));
    expect(onStuck).toHaveBeenCalledWith([7]);
  });
});

describe("readiness", () => {
  it("waits for a render of its own, and takes no work before", async () => {
    let finish = () => {};
    await start({}, async (job, signal) => {
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      await draw(job, signal);
    });
    expect(await readiness()).toEqual({
      status: 503,
      problems: ["The first self-check has not finished"],
    });
    const refusal = await readRefusal(await post({ request }));
    expect(refusal).toMatchObject({ status: 503, code: "not_ready", retryAfter: "30" });
    finish();
    await untilReady();
    expect(await leftovers()).toEqual([]);
  });

  it("says what failed and checks again", async () => {
    await start({ checkRetryMs: 20 }, () => Promise.reject(new Error("FFmpeg not found")));
    await eventually(async () =>
      expect((await readiness()).problems).toEqual(["FFmpeg not found"]),
    );
    play = draw;
    await untilReady();
  });

  it("needs every file the templates draw from the repo", async () => {
    await start();
    await untilReady();
    await rm(join(dir, "mark.png"));
    expect((await readiness()).problems).toEqual(["missing repo:mark.png"]);
  });
});

describe("shutdown", () => {
  it("cancels the render in course, tells its caller and leaves nothing", async () => {
    await start();
    await untilReady();
    play = drawForever;
    const response = await post({ request });
    await started();
    const closing = worker.close();
    const { events } = await readAnswer(response);
    expect(events.at(-1)).toMatchObject({ type: "failed", code: "stopping" });
    await closing;
    await expectNothingLeft();
    await expect(post({ request })).rejects.toThrow();
  });

  it("does not wait for an upload or for its own check", async () => {
    await start();
    await untilReady();
    const socket = connect(worker.port, "127.0.0.1").on("error", () => {});
    socket.write(
      `POST /renders HTTP/1.1\r\nHost: a\r\nAuthorization: Bearer ${SECRET}\r\nContent-Length: 900\r\n\r\n{`,
    );
    await eventually(async () => expect(await leftovers()).toHaveLength(1));
    await worker.close();
    expect(await leftovers()).toEqual([]);

    await start({}, drawForever);
    await started();
    await worker.close();
    await expectNothingLeft();
  });
});

describe("readWorkerConfig", () => {
  it("needs only the secret", () => {
    expect(readWorkerConfig({ RENDER_SECRET: SECRET })).toMatchObject({
      secret: SECRET,
      port: 3002,
      timeoutMs: 300_000,
    });
  });

  it.each([
    ["no secret", {}, "RENDER_SECRET"],
    ["a short secret", { RENDER_SECRET: "short" }, "RENDER_SECRET"],
    ["a port that is not one", { RENDER_SECRET: SECRET, RENDER_PORT: "x" }, "RENDER_PORT"],
    ["no time at all", { RENDER_SECRET: SECRET, RENDER_TIMEOUT_SECONDS: "-1" }, "RENDER_TIMEOUT"],
  ])("refuses to start with %s", (_, env, message) => {
    expect(() => readWorkerConfig(env)).toThrow(message);
  });
});

describe("a preview", () => {
  const preview = (body: unknown, init?: RequestInit) => post(body, init, "/previews");

  it("answers the page a render would play, with every file inside and no script allowed", async () => {
    await start(real);
    await untilReady();
    const response = await preview({
      request: { ...sponsor, fields: { ...sponsor.fields, lead: 'src="assets/0-logo.png" <b>' } },
      images: { logo: PNG.toString("base64") },
      brand: brandOf("sponsor"),
    });
    expect(response.status).toBe(200);
    const { html, stillAtSeconds } = (await response.json()) as CampaignPiecePreview;
    expect(stillAtSeconds).toBe(TEMPLATES.get("sponsor")?.stillAtSeconds);
    expect(html).toContain(`src="data:image/png;base64,${PNG.toString("base64")}"`);
    expect(html).toContain('url("data:font/woff2;base64,');
    expect(html).not.toMatch(/(src="|url\(")assets/);
    expect(html).toContain("default-src 'none'");
    expect(html).toContain("&lt;b&gt;");
    expect(await leftovers()).toEqual([]);
  });

  it("does not wait for a render in course", async () => {
    await start();
    await untilReady();
    play = drawForever;
    const controller = new AbortController();
    const render = await post({ request }, { signal: controller.signal });
    await firstEvent(render);
    expect((await preview({ request })).status).toBe(200);
    controller.abort();
    await vi.waitFor(async () => expect(await leftovers()).toEqual([]), 8000);
  });

  /** The slot is taken as soon as the head arrives, while the body is still on its way. */
  async function uploading() {
    const upload = sendRequest(at("/previews"), {
      method: "POST",
      headers: { Authorization: `Bearer ${SECRET}`, "Content-Length": 1000 },
    });
    upload.on("error", () => {});
    upload.write("{");
    await eventually(async () => expect(await leftovers()).toHaveLength(1));
    return upload;
  }

  it("draws one at a time, and is free again when its caller leaves", async () => {
    await start();
    await untilReady();
    const upload = await uploading();
    const refused = await preview({ request });
    expect(refused.headers.get("retry-after")).toBe("1");
    expect(await readRefusal(refused)).toMatchObject({ status: 503, code: "busy" });
    upload.destroy();
    await vi.waitFor(async () => expect((await preview({ request })).status).toBe(200), 5000);
    await eventually(async () => expect(await leftovers()).toEqual([]));
    expect(log).not.toHaveBeenCalledWith("request failed", expect.anything());
  });

  it("asks for the images only when the turn is free", async () => {
    await start();
    await untilReady();
    const upload = await uploading();
    const ask = () => {
      const asked = sendRequest(at("/previews"), {
        method: "POST",
        headers: { Authorization: `Bearer ${SECRET}`, Expect: "100-continue" },
      });
      const goAhead = vi.fn(() => asked.end(JSON.stringify({ request })));
      asked.on("continue", goAhead);
      return { goAhead, answer: once(asked, "response") as Promise<[IncomingMessage]> };
    };
    const refused = ask();
    expect((await refused.answer)[0].statusCode).toBe(503);
    expect(refused.goAhead).not.toHaveBeenCalled();
    upload.destroy();
    await vi.waitFor(async () => {
      const accepted = ask();
      expect((await accepted.answer)[0].statusCode).toBe(200);
      expect(accepted.goAhead).toHaveBeenCalledOnce();
    }, 5000);
  });

  it("does not keep the worker from stopping", async () => {
    await start();
    await untilReady();
    await uploading();
    await worker.close();
    expect(await leftovers()).toEqual([]);
  });

  it("refuses a caller without the secret and a piece that cannot be drawn", async () => {
    await start();
    await untilReady();
    expect((await preview({ request }, { headers: {} })).status).toBe(401);
    const refusal = await readRefusal(await preview({ request: { ...request, fields: {} } }));
    expect(refusal).toMatchObject({
      status: 422,
      code: "invalid_request",
      parts: { fields: ["title"] },
    });
    expect(await leftovers()).toEqual([]);
  });
});
