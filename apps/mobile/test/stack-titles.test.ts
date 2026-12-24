/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { nativeStackScreenOptions } from "@/components/navigation";

const routes = join(__dirname, "../app");
const layouts = readdirSync(routes, { recursive: true, encoding: "utf8" })
  .filter((path) => path.endsWith("_layout.tsx"))
  .map((path) => ({ path, source: readFileSync(join(routes, path), "utf8") }))
  .filter(({ source }) => /<Stack\b(?!\.)/.test(source));

/** H55: a route with no title showed "scan/person/presence/[id]" in its bar. */
describe("a stack never shows a route's file name", () => {
  it("starts every route with an empty title", () => {
    expect(nativeStackScreenOptions.title).toBe("");
  });

  it("gives every stack the shared options", () => {
    expect(layouts.length).toBeGreaterThan(5);
    const own = layouts
      .filter(
        ({ source }) =>
          !source.includes("screenOptions=") ||
          !/nativeStackScreenOptions|useTabStackScreenOptions/.test(source),
      )
      .map(({ path }) => path);
    expect(own).toEqual([]);
  });
});
