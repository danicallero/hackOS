import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import { type BrandLibrary, findWorkspaceRoot } from "../src/brand/library.js";

const repo = findWorkspaceRoot(process.cwd());

function repoFiles({ fonts, mark, ...groups }: BrandLibrary): string[] {
  const { logos, characters, illustrations, organizer } = groups;
  return [
    ...[fonts.display, fonts.text].flatMap(({ files }) => files),
    ...[{ mark }, logos, characters, illustrations, organizer].flatMap((g) => Object.values(g)),
  ].flatMap(({ source }) => (source.from === "repo" ? [source.path] : []));
}

// #1420: a file missing here would leave the worker not ready, and only once deployed.
it("the image copies every brand file the repo ships", async () => {
  const dockerfile = await readFile(join(repo, "apps/render/Dockerfile"), "utf8");
  const paths = repoFiles(HACKUDC_2027);
  expect(paths.length).toBeGreaterThan(0);
  const copied = (path: string) =>
    [path, dirname(path)].some((source) => dockerfile.includes(`${source} `));
  expect(paths.filter((path) => !copied(path))).toEqual([]);
});

// #1420: production keeps Docker on ZFS, which cannot unpack a layer that deletes a folder of the
// base image, so the worker never started there.
it.each([
  "api",
  "render",
  "web",
])("the %s image deletes no folder in its last stage", async (app) => {
  const dockerfile = await readFile(join(repo, `apps/${app}/Dockerfile`), "utf8");
  const lastStage = dockerfile.slice(dockerfile.lastIndexOf("\nFROM "));
  expect(lastStage).toContain("FROM base AS deploy");
  expect(lastStage).not.toMatch(/\brmdir\b|\brm\s+(-\S+\s+)*(-\w*[rR]|--recursive)/);
});
