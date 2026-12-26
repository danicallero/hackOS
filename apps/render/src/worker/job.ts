import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  type CampaignRenderJob,
  type CampaignRenderRequest,
  campaignRenderJobSchema,
} from "@hackos/shared/campaign-render";
import { HttpError } from "../http.js";
import { imageHeader } from "../input-image.js";
import { issueLines, RenderRequestError } from "../render.js";

/** A 5 MB file can declare a drawing that takes gigabytes once Chrome opens it. */
const IMAGE_MAX_PIXELS = 50_000_000;

export interface StoredJob {
  request: CampaignRenderRequest;
  /** Where each image was written, by name. */
  images: Record<string, string>;
}

/** Checks what the caller sent and leaves its images in `dir`. */
export async function storeJob(body: Buffer, dir: string): Promise<StoredJob> {
  const { request, images } = parseJob(body);
  const paths: Record<string, string> = {};
  for (const [name, base64] of Object.entries(images)) {
    const bytes = Buffer.from(base64, "base64");
    const header = imageHeader(bytes);
    if (header && header.width * header.height > IMAGE_MAX_PIXELS) {
      throw new RenderRequestError(
        `Image ${name} has more than ${IMAGE_MAX_PIXELS / 1_000_000} million pixels`,
        { images: [name] },
      );
    }
    paths[name] = join(dir, `input-${name}`);
    await writeFile(paths[name], bytes);
  }
  return { request, images: paths };
}

function parseJob(body: Buffer): CampaignRenderJob {
  let json: unknown;
  try {
    json = JSON.parse(body.toString());
  } catch {
    throw new HttpError(400, "The body is not JSON");
  }
  const parsed = campaignRenderJobSchema.safeParse(json);
  if (parsed.success) return parsed.data;
  const namesUnder = (part: string) =>
    parsed.error.issues
      .filter(({ path }) => path.at(-2) === part)
      .map(({ path }) => String(path.at(-1)));
  throw new RenderRequestError(issueLines(parsed.error).join("\n"), {
    fields: namesUnder("fields"),
    images: namesUnder("images"),
  });
}
