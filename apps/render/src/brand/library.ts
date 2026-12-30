import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile } from "node:fs/promises";
import { basename, dirname, extname, join } from "node:path";
import { brandPlace } from "@hackos/shared/brand";
import {
  BRAND_COLOR_DEFAULTS,
  type BrandColor,
  type BrandColors,
} from "@hackos/shared/brand-colors";
import { packageRequire } from "../package-require.js";
import { ownFontSlot } from "./own-fonts.js";

/**
 * Where a brand file comes from. HackUDC/GPUL art is not AGPL (BRANDING.md), so only what
 * the repo already ships is referenced from it; the rest is what each edition uploads (#2138).
 */
export type AssetSource =
  /** A file already in the repo, from the workspace root. */
  | { from: "repo"; path: string }
  /** The edition's own file for a slot (`@hackos/shared/brand`). */
  | { from: "brand"; slot: string }
  /** A file published in an npm package (open fonts). */
  | { from: "package"; specifier: string }
  /** An image given with the request, by its absolute path. */
  | { from: "input"; name: string; path: string; type: string };

/** Width and height are the file's own, so a template can keep its proportions. */
export interface BrandAsset {
  source: AssetSource;
  width: number;
  height: number;
}

export interface BrandFont {
  family: string;
  /**
   * Of the family's own files, in ems. The font an edition uploads takes them, so its letters
   * stand where the layouts expect them whatever its own are.
   */
  ascent: number;
  descent: number;
  files: readonly { weight: number; source: AssetSource }[];
}

export interface BrandLibrary {
  id: string;
  /** `heavy` holds the poster weights of the text family; a template asks for it by name. */
  fonts: { display: BrandFont; text: BrandFont; heavy: BrandFont };
  /** Keyed `<layout>-<color>`, as in the official logo pack. */
  logos: Readonly<Record<string, BrandAsset>>;
  mark: BrandAsset;
  characters: Readonly<Record<string, BrandAsset>>;
  illustrations: Readonly<Record<string, BrandAsset>>;
  /** Drawings of one size that play in order and start over. */
  sequences: Readonly<Record<string, readonly BrandAsset[]>>;
  /** Emilia in flat lines, as SVG markup that a piece colors (`blocks/flat-emilia.ts`). */
  flat: Readonly<Record<string, string>>;
  /** Organizer, partner and league logos, used as published. */
  partners: Readonly<Record<string, BrandAsset>>;
}

export interface BrandRoots {
  repo: string;
  /** Path on disk of the edition's files, by slot. */
  files: Readonly<Record<string, string>>;
}

export interface PlacedAsset {
  src: string;
  width: number;
  height: number;
}

export interface UsedAsset {
  source: string;
  sha256: string;
}

export function describeSource(source: AssetSource): string {
  // The name only: a stored result must not carry a path of someone's computer.
  if (source.from === "input") return `input:${source.name}`;
  if (source.from === "brand") return `brand:${source.slot}`;
  return source.from === "package"
    ? `package:${source.specifier}`
    : `${source.from}:${source.path}`;
}

/** Null when the edition has no file in that slot. */
export function resolveSource(source: AssetSource, roots: BrandRoots): string | null {
  if (source.from === "repo") return join(roots.repo, source.path);
  if (source.from === "input") return source.path;
  if (source.from === "package") return packageRequire.resolve(source.specifier);
  return roots.files[source.slot] ?? null;
}

/** The folder holding `pnpm-workspace.yaml`, from wherever the command runs inside the repo. */
export function findWorkspaceRoot(start: string): string {
  let dir = start;
  while (!existsSync(join(dir, "pnpm-workspace.yaml"))) {
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`No pnpm workspace above ${start}`);
    dir = parent;
  }
  return dir;
}

const percent = (ems: number) => `${Math.round(ems * 10_000) / 100}%`;

function fileNameOf(source: AssetSource, path: string | null): string {
  if (source.from === "input") return `${source.name}.${source.type}`;
  // By its slot: the name of what the edition uploaded can be anything.
  if (source.from === "brand") {
    return `${brandPlace(source.slot)?.fileName ?? source.slot}${extname(path ?? "")}`;
  }
  return basename(path ?? "");
}

interface StagedFile {
  /** Null for a slot the edition has no file in. */
  path: string | null;
  name: string;
  source: AssetSource;
}

/**
 * Collects the brand files a composition uses while the template writes it, then copies
 * them next to its `index.html`: the engine refuses files outside the composition folder.
 */
export class BrandStage {
  private readonly staged = new Map<string, StagedFile>();

  constructor(
    readonly library: BrandLibrary,
    private readonly roots: BrandRoots,
    private readonly ownColors: BrandColors = {},
  ) {}

  /** The colors of the edition, its own or the ones hackOS has. */
  get colors(): Record<BrandColor, string> {
    return { ...BRAND_COLOR_DEFAULTS, ...this.ownColors };
  }

  use(asset: BrandAsset): PlacedAsset {
    return { src: this.add(asset.source), width: asset.width, height: asset.height };
  }

  fontFaces(names: readonly (keyof BrandLibrary["fonts"])[] = ["display", "text"]): string {
    return names
      .flatMap((name) => {
        const { family, files, ascent, descent } = this.library.fonts[name];
        return files.map(({ weight, source }) => {
          const slot = this.ownFont(name, weight);
          const src = this.add(slot ? { from: "brand", slot } : source);
          const lines = `ascent-override: ${percent(ascent)}; descent-override: ${percent(descent)}; line-gap-override: 0%;`;
          return `@font-face { font-family: "${family}"; font-weight: ${weight}; src: url("${src}");${slot ? ` ${lines}` : ""} }`;
        });
      })
      .join("\n");
  }

  /** What people know a font of the piece by: its family, or the name of the edition's file. */
  fontName(name: keyof BrandLibrary["fonts"], weight: number): string {
    const slot = this.ownFont(name, weight);
    return (slot && brandPlace(slot)?.fileName) || this.library.fonts[name].family;
  }

  private ownFont(name: keyof BrandLibrary["fonts"], weight: number): string | null {
    return ownFontSlot(this.roots.files, name === "display" ? "title" : "text", weight);
  }

  /** What the composition uses so far, in the order it asked for it. */
  sources(): string[] {
    return [...this.staged.values()].map(({ source }) => describeSource(source));
  }

  /** The slots the composition draws and the edition has no file in. */
  missingSlots(): string[] {
    return [...this.staged.values()].flatMap(({ path, source }) =>
      source.from === "brand" && path === null ? [source.slot] : [],
    );
  }

  /** Path on disk of each file, by the name the composition links it with. */
  files(): ReadonlyMap<string, string> {
    return new Map(this.present().map(({ name, path }) => [name, path]));
  }

  async copyTo(projectDir: string): Promise<UsedAsset[]> {
    this.checkFiles();
    await mkdir(join(projectDir, "assets"), { recursive: true });
    const used: UsedAsset[] = [];
    for (const { path, name, source } of this.present()) {
      await copyFile(path, join(projectDir, name));
      const sha256 = createHash("sha256")
        .update(await readFile(path))
        .digest("hex");
      used.push({ source: describeSource(source), sha256 });
    }
    return used;
  }

  /** Says which file is missing before a render, or a whole batch, starts without it. */
  checkFiles(): void {
    for (const { path, source } of this.staged.values()) {
      if (path === null || !existsSync(path)) {
        throw new Error(`Brand file missing: ${describeSource(source)}`);
      }
    }
  }

  private present(): (StagedFile & { path: string })[] {
    return [...this.staged.values()].filter(
      (file): file is StagedFile & { path: string } => file.path !== null,
    );
  }

  private add(source: AssetSource): string {
    const key = describeSource(source);
    const known = this.staged.get(key);
    if (known) return known.name;
    const path = resolveSource(source, this.roots);
    const name = `assets/${this.staged.size}-${fileNameOf(source, path)}`;
    this.staged.set(key, { path, name, source });
    return name;
  }
}
