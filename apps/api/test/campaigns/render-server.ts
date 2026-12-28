import { createHash } from "node:crypto";
import { EventEmitter, once } from "node:events";
import { createServer, type ServerResponse } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import type { CampaignRenderEvent, CampaignRenderJob } from "@hackos/shared/campaign-render";
import { campaignTemplate } from "@hackos/shared/campaign-templates";
import { config } from "../../src/config.js";

export type Answer = (res: ServerResponse, job: CampaignRenderJob) => unknown;

export const line = (event: CampaignRenderEvent | object) => `${JSON.stringify(event)}\n`;
export const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

export const FILE = Buffer.from("the bytes of the rendered file, which nobody opens here");

export function resultOf({ request }: CampaignRenderJob, changes: object = {}) {
  return {
    request,
    template: { id: request.template, version: campaignTemplate(request.template)?.version },
    brand: "kit",
    colors: {},
    assets: [{ source: "logo.svg", sha256: "0".repeat(64) }],
    engine: { name: "hyperframes", version: "1.2.3" },
    width: 1080,
    height: 1080,
    durationSeconds: request.output === "mp4" ? 6.5 : null,
    bytes: FILE.length,
    sha256: sha256(FILE),
    ...changes,
  };
}

/** What the render worker of #1833 answers when everything goes well. */
export const renders: Answer = (res, job) => {
  res.write(line({ type: "progress", percent: 5 }));
  res.write(line({ type: "rendered", result: resultOf(job) }));
  res.end(FILE);
};

export const sends =
  (...parts: (string | Buffer)[]): Answer =>
  (res) => {
    for (const part of parts) res.write(part);
    res.end();
  };

export const refuses =
  (status: number, code: string, headers: Record<string, string> = {}): Answer =>
  (res) =>
    res.writeHead(status, headers).end(JSON.stringify({ code, message: "in the test" }));

/** Accepts the piece and stays there until the other side hangs up or `release` is called. */
export function holds(percent = 40) {
  const decision = new EventEmitter();
  const answer: Answer = async (res, job) => {
    res.write(line({ type: "progress", percent }));
    await once(decision, "release");
    renders(res, job);
  };
  return { answer, release: () => decision.emit("release") };
}

/** Answers like the render worker without drawing anything, with one answer per call. */
export async function fakeRenderWorker() {
  const jobs: CampaignRenderJob[] = [];
  const secrets: (string | undefined)[] = [];
  const answers: Answer[] = [];
  let cut = 0;
  let busy = 0;
  let uninvited = 0;
  const server = createServer(async (req, res) => {
    const body: Buffer[] = [];
    for await (const chunk of req) body.push(chunk);
    const job = JSON.parse(Buffer.concat(body).toString()) as CampaignRenderJob;
    jobs.push(job);
    secrets.push(req.headers.authorization);
    res.on("close", () => {
      if (!res.writableFinished) cut += 1;
    });
    await (answers.shift() ?? renders)(res, job);
  });
  server.on("checkContinue", async (req, res) => {
    if (busy === 0) {
      res.writeContinue();
      server.emit("request", req, res);
      return;
    }
    busy -= 1;
    await sleep(50);
    uninvited += req.readableLength;
    refuses(503, "busy", { "retry-after": "1" })(res, {} as CampaignRenderJob);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  setRenderConfig(`http://127.0.0.1:${port}`, RENDER_SECRET);
  return {
    jobs,
    secrets,
    port,
    /** The next calls get these answers, in order; the rest go well. */
    next: (...some: Answer[]) => answers.push(...some),
    cuts: () => cut,
    /** Somebody else has the turn the next `times` that a caller asks before sending its piece. */
    busyFor: (times: number) => {
      busy = times;
    },
    /** Bytes of a piece that came without having the turn. */
    uninvited: () => uninvited,
    async close() {
      setRenderConfig();
      server.closeAllConnections();
      if (server.listening) await new Promise((resolve) => server.close(resolve));
      await sleep(0);
    },
  };
}

export const RENDER_SECRET = "a-made-up-secret-of-32-characters";

export function setRenderConfig(url?: string, secret?: string): void {
  Object.assign(config, { RENDER_WORKER_URL: url, RENDER_SECRET: secret });
}
