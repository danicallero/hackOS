import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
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
 * Every file the library names must exist with the size it declares, or a template would
 * stretch it. Files in the brand folder are checked only when that folder is given.
 */
export async function checkLibrary(library: BrandLibrary, roots: BrandRoots): Promise<string[]> {
  const reachable = (source: AssetSource) => source.from !== "brand-dir" || roots.brandDir;
  const problems: string[] = [];
  for (const source of fontSources(library).filter(reachable)) {
    if (!existsSync(resolveSource(source, roots)))
      problems.push(`missing ${describeSource(source)}`);
  }
  for (const { source, width, height } of assetsOf(library).filter((a) => reachable(a.source))) {
    const path = resolveSource(source, roots);
    if (!existsSync(path)) {
      problems.push(`missing ${describeSource(source)}`);
      continue;
    }
    const actual = await intrinsicSize(path);
    if (Math.abs(actual.width - width) > 0.01 || Math.abs(actual.height - height) > 0.01) {
      problems.push(
        `${describeSource(source)} is ${actual.width}x${actual.height}, the library says ${width}x${height}`,
      );
    }
  }
  return problems;
}
