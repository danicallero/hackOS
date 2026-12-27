import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import {
  CAMPAIGN_FORMATS,
  type CampaignPublicFact,
  type CampaignRenderRequest,
  type CampaignRenderResult,
  campaignOutputFormat,
  campaignRenderRequestSchema,
} from "@hackos/shared/campaign-render";
import {
  type BrandAsset,
  type BrandLibrary,
  type BrandRoots,
  BrandStage,
} from "./brand/library.js";
import { type EngineJob, EngineStoppedError, type RenderEngine } from "./engine.js";
import { inputImage } from "./input-image.js";
import { TEMPLATES } from "./templates/index.js";
import type { CampaignTemplate } from "./templates/template.js";

/** The parts of a request an error is about, so a form can show it beside them. */
export type RequestParts = Partial<
  Record<"fields" | "images" | "confirmedPublic", readonly string[]>
>;

/** A request that can never render as given; retrying it is pointless. */
export class RenderRequestError extends Error {
  constructor(
    message: string,
    readonly parts: RequestParts = {},
  ) {
    super(message);
  }
}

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

/** What a schema refuses, one readable line for each problem. */
export const issueLines = ({
  issues,
}: {
  issues: readonly { path: readonly PropertyKey[]; message: string }[];
}): string[] => issues.map(({ path, message }) => `${path.join(".") || "request"}: ${message}`);

export interface ComposedPiece {
  request: CampaignRenderRequest;
  template: CampaignTemplate;
  html: string;
  /** The files the HTML links. */
  stage: BrandStage;
}

/** Checks a request and writes its HTML: what a render plays and the lab shows. */
export async function composePiece(
  input: unknown,
  { brand, brandRoots, images: imagePaths }: Pick<RenderOptions, "brand" | "brandRoots" | "images">,
): Promise<ComposedPiece> {
  const parsed = campaignRenderRequestSchema.safeParse(input);
  if (!parsed.success) {
    throw new RenderRequestError(issueLines(parsed.error).join("\n"), {
      fields: parsed.error.issues
        .filter(({ path }) => path[0] === "fields" && path.length > 1)
        .map(({ path }) => String(path[1])),
    });
  }
  const request = parsed.data;
  const template = TEMPLATES.get(request.template);
  if (!template) throw new RenderRequestError(`Unknown template "${request.template}"`);
  checkFields(template, request.fields);
  checkConfirmedPublic(template, request.fields, request.confirmedPublic ?? []);
  const images = await readImages(template, imagePaths ?? {});

  const format = campaignOutputFormat(CAMPAIGN_FORMATS[request.format], request.output);
  const stage = new BrandStage(brand, brandRoots);
  const html = template.compose({
    formatId: request.format,
    format,
    locale: request.locale,
    fields: withoutBlanks(request.fields),
    images,
    brand: stage,
  });
  stage.checkFiles();
  return { request, template, html, stage };
}

/** Throws whatever is wrong with the request, without writing or starting anything. */
export async function prepareRender(
  input: unknown,
  { engine, outPath, timeoutMs, ...options }: RenderOptions,
): Promise<PreparedRender> {
  const { request, template, html, stage } = await composePiece(input, options);
  const target = resolve(outPath);
  if (extname(target) !== `.${request.output}`) {
    throw new RenderRequestError(`The output path must end in .${request.output}`);
  }
  const format = campaignOutputFormat(CAMPAIGN_FORMATS[request.format], request.output);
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
        brand: options.brand.id,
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

/** A blank field is one left out: a template would draw an empty shape for it. */
const withoutBlanks = (fields: Record<string, string>) =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => value.trim() !== ""));

function checkFields(template: CampaignTemplate, fields: Record<string, string>) {
  const known = new Set([...template.requiredFields, ...template.optionalFields]);
  const unknown = Object.keys(fields).filter((name) => !known.has(name));
  if (unknown.length > 0) {
    throw new RenderRequestError(`Template "${template.id}" has no field ${unknown.join(", ")}`, {
      fields: unknown,
    });
  }
  const missing = template.requiredFields.filter((name) => !fields[name]?.trim());
  if (missing.length > 0) {
    throw new RenderRequestError(`Template "${template.id}" needs ${missing.join(", ")}`, {
      fields: missing,
    });
  }
  checkLengths(template, fields);
  checkValues(template, fields);
  checkRules(template, fields);
}

/**
 * H60: no piece may reveal a result or a name that is not public yet. This layer has no
 * database, so it cannot know; it refuses to guess and asks the caller to say so, and the
 * result keeps that statement. Whoever calls it with real data checks it first
 * (docs/campaign-render.md § What a piece reveals).
 */
function checkConfirmedPublic(
  template: CampaignTemplate,
  fields: Record<string, string>,
  confirmed: readonly CampaignPublicFact[],
) {
  const byField = template.fieldReveals ?? {};
  const revealed = new Set([
    ...(template.reveals ?? []),
    ...Object.keys(byField)
      .filter((name) => fields[name]?.trim())
      .map((name) => byField[name] as CampaignPublicFact),
  ]);
  const unconfirmed = [...revealed].filter((fact) => !confirmed.includes(fact));
  if (unconfirmed.length > 0) {
    throw new RenderRequestError(
      `Template "${template.id}" reveals ${unconfirmed.join(", ")}; the request must confirm it is already public (confirmedPublic)`,
      { confirmedPublic: unconfirmed },
    );
  }
  const unrelated = confirmed.filter((fact) => !revealed.has(fact));
  if (unrelated.length > 0) {
    throw new RenderRequestError(`This piece does not reveal ${unrelated.join(", ")}`, {
      confirmedPublic: unrelated,
    });
  }
}

async function readImages(
  template: CampaignTemplate,
  paths: Readonly<Record<string, string>>,
): Promise<Record<string, BrandAsset>> {
  const required = template.requiredImages ?? [];
  const known = new Set([...required, ...(template.optionalImages ?? [])]);
  const unknown = Object.keys(paths).filter((name) => !known.has(name));
  if (unknown.length > 0) {
    throw new RenderRequestError(`Template "${template.id}" has no image ${unknown.join(", ")}`, {
      images: unknown,
    });
  }
  const missing = required.filter((name) => !paths[name]);
  if (missing.length > 0) {
    throw new RenderRequestError(`Template "${template.id}" needs image ${missing.join(", ")}`, {
      images: missing,
    });
  }
  try {
    const entries = Object.entries(paths).map(
      async ([name, path]) => [name, await inputImage(name, path)] as const,
    );
    return Object.fromEntries(await Promise.all(entries));
  } catch (error) {
    throw new RenderRequestError(error instanceof Error ? error.message : String(error));
  }
}

function checkLengths(template: CampaignTemplate, fields: Record<string, string>) {
  const limits = template.fieldMaxLength ?? {};
  const tooLong = Object.entries(fields)
    .filter(([name, value]) => value.length > (limits[name] ?? Number.POSITIVE_INFINITY))
    .map(([name]) => name);
  if (tooLong.length > 0) {
    const detail = tooLong.map((name) => `${name} (${limits[name]})`).join(", ");
    throw new RenderRequestError(`Template "${template.id}" allows fewer characters in ${detail}`, {
      fields: tooLong,
    });
  }
}

function checkValues(template: CampaignTemplate, fields: Record<string, string>) {
  for (const [name, allowed] of Object.entries(template.fieldValues ?? {})) {
    const value = fields[name];
    if (value !== undefined && !allowed.includes(value)) {
      throw new RenderRequestError(
        `Template "${template.id}" takes ${allowed.join(" or ")} in ${name}`,
        { fields: [name] },
      );
    }
  }
}

function checkRules(template: CampaignTemplate, fields: Record<string, string>) {
  for (const [name, { pattern, hint }] of Object.entries(template.fieldRules ?? {})) {
    const value = fields[name];
    if (value !== undefined && !pattern.test(value)) {
      throw new RenderRequestError(`Template "${template.id}" takes ${hint} in ${name}`);
    }
  }
}

async function sha256Of(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}
