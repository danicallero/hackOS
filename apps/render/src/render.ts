import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import {
  CAMPAIGN_FORMATS,
  type CampaignRenderRequest,
  type CampaignRenderResult,
  campaignRenderRequestSchema,
} from "@hackos/shared/campaign-render";
import { type BrandLibrary, type BrandRoots, BrandStage } from "./brand/library.js";
import { type EngineJob, EngineStoppedError, type RenderEngine } from "./engine.js";
import { TEMPLATES } from "./templates/index.js";
import type { CampaignTemplate } from "./templates/template.js";

/** A request that can never render as given; retrying it is pointless. */
export class RenderRequestError extends Error {}

/** The render used up its time; another attempt would most likely use it up again. */
export class RenderTimeoutError extends Error {}

/** `survivors` are the PIDs of the render that could not be ended. */
export class RenderCanceledError extends Error {
  constructor(
    readonly survivors: readonly number[],
    options?: ErrorOptions,
  ) {
    super("The render was canceled", options);
  }
}

export interface RenderOptions {
  engine: RenderEngine;
  brand: BrandLibrary;
  brandRoots: BrandRoots;
  /** Absolute paths of the images the template takes, by name. */
  images?: Readonly<Record<string, string>>;
  outPath: string;
  timeoutMs: number;
}

export interface RunOptions extends Pick<EngineJob, "onProgress" | "parallel"> {
  /** Cancels the render; the timeout counts apart. */
  signal?: AbortSignal;
}

/** A request already checked and composed: running it is all that is left. */
export interface PreparedRender {
  request: CampaignRenderRequest;
  template: CampaignRenderResult["template"];
  run(options?: RunOptions): Promise<CampaignRenderResult>;
}

export async function renderCampaign(
  input: unknown,
  options: RenderOptions,
): Promise<CampaignRenderResult> {
  const render = await prepareRender(input, options);
  return render.run();
}

/** Throws whatever is wrong with the request, without writing or starting anything. */
export async function prepareRender(
  input: unknown,
  { engine, brand, brandRoots, images, outPath, timeoutMs }: RenderOptions,
): Promise<PreparedRender> {
  const parsed = campaignRenderRequestSchema.safeParse(input);
  if (!parsed.success) throw new RenderRequestError(parsed.error.message);
  const request = parsed.data;
  const template = TEMPLATES.get(request.template);
  if (!template) throw new RenderRequestError(`Unknown template "${request.template}"`);
  checkFields(template, request.fields);
  const target = resolve(outPath);
  if (extname(target) !== `.${request.output}`) {
    throw new RenderRequestError(`The output path must end in .${request.output}`);
  }

  const unknownImages = Object.keys(images ?? {});
  if (unknownImages.length > 0) {
    throw new RenderRequestError(
      `Template "${template.id}" has no image ${unknownImages.join(", ")}`,
    );
  }

  const format = CAMPAIGN_FORMATS[request.format];
  const stage = new BrandStage(brand, brandRoots);
  const html = template.compose({
    formatId: request.format,
    format,
    locale: request.locale,
    fields: request.fields,
    brand: stage,
  });
  stage.checkFiles();
  const identity = { id: template.id, version: template.version };

  return {
    request,
    template: identity,
    async run({ signal, onProgress, parallel } = {}) {
      await mkdir(dirname(target), { recursive: true });
      // Next to the output, not in the system temp folder: renders write hundreds of MB of
      // frames and the hosts keep /tmp small.
      const projectDir = await mkdtemp(join(dirname(target), ".render-"));
      let assets: CampaignRenderResult["assets"];
      try {
        await writeFile(join(projectDir, "index.html"), html);
        assets = await stage.copyTo(projectDir);
        await renderInTime(
          engine,
          {
            projectDir,
            output: request.output,
            outPath: target,
            stillAtSeconds: template.stillAtSeconds,
            onProgress,
            parallel,
          },
          timeoutMs,
          signal,
        );
      } finally {
        // Windows frees the files of a process a moment after it has ended.
        await rm(projectDir, { recursive: true, force: true, maxRetries: 10 });
      }

      return {
        request,
        template: identity,
        brand: brand.id,
        assets,
        engine: { name: engine.name, version: engine.version },
        width: format.width,
        height: format.height,
        durationSeconds: request.output === "mp4" ? template.durationSeconds : null,
        bytes: (await stat(target)).size,
        sha256: await sha256Of(target),
        path: target,
      };
    },
  };
}

async function renderInTime(
  engine: RenderEngine,
  job: EngineJob,
  timeoutMs: number,
  canceled: AbortSignal | undefined,
): Promise<void> {
  const timeout = AbortSignal.timeout(timeoutMs);
  try {
    await engine.render(job, canceled ? AbortSignal.any([canceled, timeout]) : timeout);
  } catch (error) {
    if (canceled?.aborted) {
      const survivors = error instanceof EngineStoppedError ? error.survivors : [];
      throw new RenderCanceledError(survivors, { cause: error });
    }
    if (timeout.aborted && error instanceof Error) {
      throw new RenderTimeoutError(error.message, { cause: error });
    }
    throw error;
  }
}

function checkFields(template: CampaignTemplate, fields: Record<string, string>) {
  const known = new Set([...template.requiredFields, ...template.optionalFields]);
  const unknown = Object.keys(fields).filter((name) => !known.has(name));
  if (unknown.length > 0) {
    throw new RenderRequestError(`Template "${template.id}" has no field ${unknown.join(", ")}`);
  }
  const missing = template.requiredFields.filter((name) => !fields[name]?.trim());
  if (missing.length > 0) {
    throw new RenderRequestError(`Template "${template.id}" needs ${missing.join(", ")}`);
  }
}

async function sha256Of(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}
