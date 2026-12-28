import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { prepareRender, type RenderOptions } from "../render.js";
import { sampleTemplate } from "../templates/sample.js";

export interface SelfCheckOptions extends Pick<RenderOptions, "engine" | "brand" | "timeoutMs"> {
  /** Where the files of the repo that the templates draw are. */
  repo: string;
  workDir: string;
}

/**
 * Renders the sample as a video: it only works with a Chrome that starts under the limits of
 * the container, an FFmpeg with its encoder and a work folder that can be written.
 */
export async function selfCheck(
  { workDir, repo, ...options }: SelfCheckOptions,
  signal: AbortSignal,
): Promise<void> {
  const dir = await mkdtemp(join(workDir, "check-"));
  try {
    const request = {
      template: sampleTemplate.id,
      format: "square",
      locale: "es",
      output: "mp4",
      fields: sampleTemplate.sampleFields,
    };
    const render = await prepareRender(request, {
      ...options,
      brandRoots: { repo, files: {} },
      outPath: join(dir, "check.mp4"),
    });
    // With a listener the engine keeps its output instead of mixing it with the log.
    await render.run({ signal, onProgress: () => {}, parallel: true });
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 10 });
  }
}
