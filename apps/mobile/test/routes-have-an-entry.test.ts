/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const mobile = join(__dirname, "..");
const repo = join(mobile, "../..");
const routesDir = join(mobile, "app");

const SOURCES = [
  routesDir,
  join(mobile, "components"),
  join(mobile, "lib"),
  join(mobile, "widgets"),
  join(repo, "apps/api/src"),
  join(repo, "packages/shared/src"),
];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx?$/.test(name) && !name.includes(".test.") ? [path] : [];
  });
}

/** Waiting for a decision, not allowed to grow: #1926. */
const WITHOUT_ENTRY = ["/others/sync-queue"];

/** `(tabs)/others/team/[entryId].tsx` → `/others/team/[entryId]` */
function address(file: string): string {
  const path = relative(routesDir, file)
    .replace(/\.tsx?$/, "")
    .replace(/\([^)]*\)\//g, "")
    .replace(/(^|\/)index$/, "");
  return `/${path}`;
}

function opens(source: string, route: string): boolean {
  const dynamic = route.indexOf("/[");
  const fixed = (dynamic < 0 ? route : route.slice(0, dynamic)).replace(/[-/]/g, "\\$&");
  return new RegExp(`${fixed}${dynamic < 0 ? "(?=[\"'`?#])" : "/(?:\\$\\{|\\[)"}`).test(source);
}

/** H28: the wallet page a redesign replaced stayed in the app, open to anyone with its URL. */
it("has something that opens every screen", () => {
  const sources = SOURCES.flatMap(files).map((path) => ({
    path,
    text: readFileSync(path, "utf8"),
  }));
  const orphans = files(routesDir)
    .filter((file) => !/(^|\/)(_layout|\+[\w-]+)\.tsx?$/.test(file) && address(file) !== "/")
    .filter(
      (file) => !sources.some(({ path, text }) => path !== file && opens(text, address(file))),
    )
    .map(address);
  expect(orphans).toEqual(WITHOUT_ENTRY);
});
