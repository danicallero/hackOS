import { randomInt } from "node:crypto";
import type { CampaignRenderJob } from "@hackos/shared/campaign-render";
import { campaignTemplate } from "@hackos/shared/campaign-templates";
import type { CampaignPieceContent, CampaignRender } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { pool } from "../../src/db/pool.js";
import { deletePrefix } from "../../src/lib/storage.js";
import { asUser, createUserWithCapabilities, type useTestApp } from "../helpers.js";
import { restoreBrand } from "./brand-fixtures.js";
import { campaignRequests } from "./fixtures.js";
import { fakeRenderWorker } from "./render-server.js";

export type Headers = Record<string, string>;

export const createProducer = () =>
  createUserWithCapabilities([
    CAPABILITIES.CAMPAIGNS_READ,
    CAPABILITIES.CAMPAIGNS_WRITE,
    CAPABILITIES.CAMPAIGNS_RENDER,
  ]);

export const notice = (headline = "Cambio de aula", level = "info") => ({
  fields: { headline, level },
  images: {},
});

const CONTENT = { es: notice(), gl: notice("Cambio de sala") };
export const ONE_PNG = { languages: ["es"], formats: ["square"], outputs: ["png"] };

export interface PieceInput {
  name?: string;
  template?: string;
  version?: number;
  content?: CampaignPieceContent;
}

export function renderWorld(getApp: ReturnType<typeof useTestApp>) {
  const requests = campaignRequests(getApp);
  const { call, createCampaign } = requests;
  let server: Awaited<ReturnType<typeof fakeRenderWorker>>;

  beforeEach(async () => {
    server = await fakeRenderWorker();
    // The database starts from scratch in every test, but the bucket keeps its files.
    await pool.query(`ALTER TABLE campaigns ALTER COLUMN id RESTART WITH ${randomInt(1e6, 2e9)}`);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await restoreBrand();
    await server.close();
    const { rows } = await pool.query<{ id: number }>("SELECT id FROM campaigns");
    for (const { id } of rows) await deletePrefix(`campaigns/${id}/`);
  });

  async function createPiece(headers: Headers, campaignId: number, input: PieceInput = {}) {
    const { name = "Aviso", template = "notice", content = CONTENT } = input;
    const version = input.version ?? campaignTemplate(template)?.version ?? 1;
    const res = await call(headers, "POST", `/${campaignId}/pieces`, {
      ...{ name, content },
      template: { id: template, version },
    });
    expect(res.statusCode, res.body).toBe(201);
    return `/${campaignId}/pieces/${res.json().id}`;
  }

  async function producerWithPiece(input?: PieceInput) {
    const producer = await createProducer();
    const headers = asUser(producer);
    const { id } = await createCampaign(headers);
    return { producer, headers, id, piece: await createPiece(headers, id, input) };
  }

  const ask = (headers: Headers, piece: string, body: object = ONE_PNG, version = 1) =>
    call(headers, "POST", `${piece}/versions/${version}/renders`, body as Record<string, unknown>);

  async function asked(
    headers: Headers,
    piece: string,
    body?: object,
    version?: number,
  ): Promise<CampaignRender[]> {
    const res = await ask(headers, piece, body, version);
    expect(res.statusCode, res.body).toBe(202);
    return res.json().items;
  }

  async function producerWithRender(input?: PieceInput) {
    const context = await producerWithPiece(input);
    const [render] = await asked(context.headers, context.piece);
    const { id: renderId } = render as CampaignRender;
    return { ...context, renderId, path: `/${context.id}/renders/${renderId}` };
  }

  const read = async (headers: Headers, path: string): Promise<CampaignRender> =>
    (await call(headers, "GET", path)).json();

  return {
    ...requests,
    ...{ createPiece, producerWithPiece, producerWithRender, ask, asked, read },
    server: () => server,
    headlines: () => server.jobs.map(({ request }: CampaignRenderJob) => request.fields.headline),
  };
}

/** One tick of the worker process. */
export async function work(signal?: AbortSignal): Promise<void> {
  const { processCampaignRenders } = await import("../../src/modules/campaigns/render-worker.js");
  await processCampaignRenders(signal);
}

/** Skips the wait before the next try. */
export const makeDue = () =>
  pool.query("UPDATE campaign_renders SET next_attempt_at = now() WHERE status = 'queued'");

export async function renderState(id: number) {
  const { rows } = await pool.query(
    `SELECT status, attempts, error, asset_id IS NOT NULL AS "hasFile",
            lease_token IS NOT NULL AS "isLeased",
            GREATEST(0, round(extract(epoch FROM next_attempt_at - now())))::int AS wait
       FROM campaign_renders WHERE id = $1`,
    [id],
  );
  return rows[0];
}

export const waitUntilRunning = (id: number) =>
  expect.poll(async () => (await renderState(id)).status, { timeout: 5000 }).toBe("running");

/** Makes one of the clocks of the code under test run out at once. */
export function shorten(name: "setTimeout" | "setInterval", from: number, to: number) {
  const original = globalThis[name] as (...args: unknown[]) => unknown;
  vi.spyOn(globalThis, name).mockImplementation(((
    run: () => void,
    delay?: number,
    ...args: unknown[]
  ) => original(run, delay === from ? to : delay, ...args)) as never);
}
