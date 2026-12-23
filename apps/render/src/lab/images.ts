import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inputImage } from "../input-image.js";
import { RenderRequestError } from "../render.js";

const MAX_IMAGES = 20;

/**
 * Images picked in the browser, in a private temporary folder while the lab runs. The browser
 * only ever names them by id, never by path.
 */
export class LabImages {
  private readonly paths = new Map<string, string>();

  private constructor(private readonly dir: string) {}

  static async open(): Promise<LabImages> {
    return new LabImages(await mkdtemp(join(tmpdir(), "hackos-lab-")));
  }

  async add(bytes: Buffer): Promise<string> {
    const id = randomUUID();
    const path = join(this.dir, id);
    await writeFile(path, bytes);
    try {
      await inputImage("file", path);
    } catch (error) {
      await rm(path);
      throw error;
    }
    this.paths.set(id, path);
    const [oldest] = this.paths;
    if (oldest && this.paths.size > MAX_IMAGES) {
      this.paths.delete(oldest[0]);
      await rm(oldest[1], { force: true });
    }
    return id;
  }

  /** Paths by image name, from ids by image name. */
  pathsOf(ids: Record<string, string>): Record<string, string> {
    const lost = Object.keys(ids).filter((name) => !this.paths.has(ids[name] ?? ""));
    if (lost.length > 0) {
      throw new RenderRequestError(`The lab no longer has ${lost.join(", ")}: choose it again`, {
        images: lost,
      });
    }
    return Object.fromEntries(Object.entries(ids).map(([name, id]) => [name, this.use(id)]));
  }

  async close(): Promise<void> {
    await rm(this.dir, { recursive: true, force: true, maxRetries: 10 });
  }

  /** Moves it to the end, so the one that goes when there are too many is the least used. */
  private use(id: string): string {
    const path = this.paths.get(id) as string;
    this.paths.delete(id);
    this.paths.set(id, path);
    return path;
  }
}
