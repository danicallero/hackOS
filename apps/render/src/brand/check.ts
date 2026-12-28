import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { BRAND_SLOTS, brandShapeProblem } from "@hackos/shared/brand";
import {
  type AssetSource,
  type BrandAsset,
  type BrandLibrary,
  type BrandRoots,
  describeSource,
  resolveSource,
} from "./library.js";

/** The size a file declares: PNG header, or the SVG view box. */
export async function intrinsicSize(path: string): Promise<{ width: number; height: number }> {
  const bytes = await readFile(path);
  if (path.endsWith(".png")) {
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  const viewBox = /viewBox="([^"]+)"/
    .exec(bytes.toString("utf8"))?.[1]
    ?.trim()
    .split(/[\s,]+/);
  if (path.endsWith(".svg") && viewBox?.length === 4) {
    return { width: Number(viewBox[2]), height: Number(viewBox[3]) };
  }
  throw new Error(`Cannot read the size of ${path}`);
}

function assetsOf(library: BrandLibrary): BrandAsset[] {
  return [
    ...Object.values(library.logos),
    library.mark,
    ...Object.values(library.characters),
    ...Object.values(library.illustrations),
    ...Object.values(library.sequences).flat(),
    ...Object.values(library.partners),
  ];
}

function fontSources(library: BrandLibrary): AssetSource[] {
  return Object.values(library.fonts).flatMap(({ files }) => files.map(({ source }) => source));
}

/**
 * Every file the repo and the packages ship must exist with the size the library declares, or a
 * template would stretch it.
 */
export async function checkLibrary(library: BrandLibrary, repo: string): Promise<string[]> {
  const roots: BrandRoots = { repo, files: {} };
  const problems: string[] = [];
  const present = (source: AssetSource): string | null => {
    if (source.from === "brand") return null;
    const path = resolveSource(source, roots);
    if (path && existsSync(path)) return path;
    problems.push(`missing ${describeSource(source)}`);
    return null;
  };
  for (const source of fontSources(library)) present(source);
  for (const { source, width, height } of assetsOf(library)) {
    const path = present(source);
    if (!path) continue;
    const actual = await intrinsicSize(path);
    if (Math.abs(actual.width - width) > 0.01 || Math.abs(actual.height - height) > 0.01) {
      problems.push(
        `${describeSource(source)} is ${actual.width}x${actual.height}, the library says ${width}x${height}`,
      );
    }
  }
  return problems;
}

/** Whether a folder has a drawing for every slot, as hackOS would take it when uploaded. */
export async function checkBrandFiles(files: BrandRoots["files"]): Promise<string[]> {
  const problems: string[] = [];
  for (const slot of BRAND_SLOTS) {
    const path = files[slot.key];
    if (!path) {
      problems.push(`missing ${slot.key} (a file named ${slot.fileName})`);
      continue;
    }
    const size = await intrinsicSize(path);
    const mimeType = path.endsWith(".png") ? "image/png" : "image/svg+xml";
    if (brandShapeProblem(slot, { mimeType, ...size })) {
      problems.push(
        `${slot.key} is ${size.width}x${size.height}, its slot is ${slot.width}x${slot.height}`,
      );
    }
  }
  return problems;
}
