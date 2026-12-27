import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import {
  CAMPAIGN_FORMATS,
  type CampaignRenderResult,
  campaignOutputFormat,
  campaignRenderRequestSchema,
} from "@hackos/shared/campaign-render";
import { type BrandLibrary, type BrandRoots, BrandStage } from "./brand/library.js";
import type { RenderEngine } from "./engine.js";
import { TEMPLATES } from "./templates/index.js";
import type { CampaignTemplate } from "./templates/template.js";

/** A request that can never render as given; retrying it is pointless. */
export class RenderRequestError extends Error {}

export interface RenderOptions {
  engine: RenderEngine;
  brand: BrandLibrary;
  brandRoots: BrandRoots;
  outPath: string;
  timeoutMs: number;
}

export async function renderCampaign(
  input: unknown,
  { engine, brand, brandRoots, outPath, timeoutMs }: RenderOptions,
): Promise<CampaignRenderResult> {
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

  const format = campaignOutputFormat(CAMPAIGN_FORMATS[request.format], request.output);
  const stage = new BrandStage(brand, brandRoots);
  const html = template.compose({
    formatId: request.format,
    format,
    locale: request.locale,
    fields: request.fields,
    brand: stage,
  });
  await mkdir(dirname(target), { recursive: true });
  // Next to the output, not in the system temp folder: renders write hundreds of MB of
  // frames and the hosts keep /tmp small.
  const projectDir = await mkdtemp(join(dirname(target), ".render-"));
  let assets: CampaignRenderResult["assets"];
  try {
    await writeFile(join(projectDir, "index.html"), html);
    assets = await stage.copyTo(projectDir);
    await engine.render(
      {
        projectDir,
        output: request.output,
        outPath: target,
        stillAtSeconds: template.stillAtSeconds,
      },
      AbortSignal.timeout(timeoutMs),
    );
  } finally {
    // Windows frees the files of a process a moment after it has ended.
    await rm(projectDir, { recursive: true, force: true, maxRetries: 10 });
  }

  return {
    request,
    template: { id: template.id, version: template.version },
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
  checkLengths(template, fields);
}

function checkLengths(template: CampaignTemplate, fields: Record<string, string>) {
  const limits = template.fieldMaxLength ?? {};
  const tooLong = Object.entries(fields)
    .filter(([name, value]) => value.length > (limits[name] ?? Number.POSITIVE_INFINITY))
    .map(([name]) => name);
  if (tooLong.length > 0) {
    const detail = tooLong.map((name) => `${name} (${limits[name]})`).join(", ");
    throw new RenderRequestError(`Template "${template.id}" allows fewer characters in ${detail}`);
  }
}

async function sha256Of(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}
