import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { brandPlace } from "@hackos/shared/brand";
import type { BrandColors } from "@hackos/shared/brand-colors";
import {
  type CampaignRenderJob,
  type CampaignRenderRequest,
  campaignRenderJobSchema,
  CAMPAIGN_RENDER_IMAGE_MAX_PIXELS as IMAGE_MAX_PIXELS,
} from "@hackos/shared/campaign-render";
import { HttpError } from "../http.js";
import { imageHeader } from "../input-image.js";
import { issueLines, RenderRequestError } from "../render.js";

export interface StoredJob {
  request: CampaignRenderRequest;
  /** Where each image was written, by name. */
  images: Record<string, string>;
  /** Where each file of the edition's brand was written, by slot. */
  brand: Record<string, string>;
  colors: BrandColors;
}

/** Checks what the caller sent and leaves its files in `dir`. */
export async function storeJob(body: Buffer, dir: string): Promise<StoredJob> {
  const { request, images, brand, colors } = parseJob(body);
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
  return { request, images: paths, brand: await storeBrand(brand, dir), colors };
}

const OPEN_TYPE = "OTTO";

/** The API checked what each one is, and cleaned the drawings, when it was uploaded. */
function extensionOf(slot: string, bytes: Buffer): string {
  if (brandPlace(slot)?.group === "fonts") {
    return bytes.toString("latin1", 0, OPEN_TYPE.length) === OPEN_TYPE ? "otf" : "ttf";
  }
  return imageHeader(bytes)?.type === "png" ? "png" : "svg";
}

async function storeBrand(
  brand: CampaignRenderJob["brand"],
  dir: string,
): Promise<Record<string, string>> {
  const paths: Record<string, string> = {};
  for (const [slot, base64] of Object.entries(brand)) {
    const bytes = Buffer.from(base64, "base64");
    paths[slot] = join(dir, `brand-${slot}.${extensionOf(slot, bytes)}`);
    await writeFile(paths[slot], bytes);
  }
  return paths;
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
    brand: namesUnder("brand"),
  });
}
