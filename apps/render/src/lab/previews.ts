import { randomUUID } from "node:crypto";
import { composePiece, type RenderOptions } from "../render.js";
import type { LabImages } from "./images.js";

interface Preview {
  html: string;
  /** Path on disk of each file the composition links, by the name it links it with. */
  files: ReadonlyMap<string, string>;
}

/** The page shows one while the next one loads; the rest covers other tabs. */
const MAX_PREVIEWS = 12;

/** The last pieces composed, each with the HTML a render of the same request would play. */
export class LabPreviews {
  private readonly previews = new Map<string, Preview>();

  constructor(
    private readonly brand: Pick<RenderOptions, "brand" | "brandRoots">,
    private readonly images: LabImages,
  ) {}

  async add(body: string): Promise<string> {
    const { request, images } = JSON.parse(body) as {
      request?: object;
      images?: Record<string, string>;
    };
    const { html, stage } = await composePiece(
      { ...request, output: "png" },
      { ...this.brand, images: this.images.pathsOf(images ?? {}) },
    );
    const id = randomUUID();
    this.previews.set(id, { html, files: stage.files() });
    const [oldest] = this.previews.keys();
    if (oldest && this.previews.size > MAX_PREVIEWS) this.previews.delete(oldest);
    return id;
  }

  get(id: string): Preview | undefined {
    return this.previews.get(id);
  }
}
