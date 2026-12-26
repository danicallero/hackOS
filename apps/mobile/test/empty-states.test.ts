/// <reference types="node" />
/**
 * A page with nothing in it says so through the shared pieces (H55): `EmptyState` when there was
 * never anything, `NoResultsState` when a search or a filter hides it, `PanePlaceholder` for a
 * second pane with nothing chosen.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import en from "@hackos/shared/locales/en/mobile.json";
import es from "@hackos/shared/locales/es/mobile.json";
import gl from "@hackos/shared/locales/gl/mobile.json";

const ROOT = join(__dirname, "..");
const NO_RESULTS = "components/no-results-state.tsx";
const STATE = /<(EmptyState|ScreenState|PanePlaceholder)\b[\s\S]*?\/>/g;

function sources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sources(path);
    return entry.name.endsWith(".tsx") ? [path] : [];
  });
}

const files = [...sources(join(ROOT, "app")), ...sources(join(ROOT, "components"))].map((path) => ({
  path: relative(ROOT, path),
  code: readFileSync(path, "utf8"),
}));
const states = files.flatMap(({ path, code }) =>
  [...code.matchAll(STATE)].map(([markup]) => ({ path, markup })),
);

it("only NoResultsState says that a search found nothing", () => {
  const own = files.filter(
    ({ path, code }) => path !== NO_RESULTS && code.includes('"scannerNoResults"'),
  );
  const glass = states.filter(
    ({ path, markup }) => path !== NO_RESULTS && markup.includes("magnifyingglass"),
  );
  expect([...own, ...glass].map(({ path }) => path)).toEqual([]);
});

it("titles name what is missing, without a full stop", () => {
  const keys = states.flatMap(({ markup }) => {
    const title = markup.match(/title=\{([\s\S]*?)\}/)?.[1] ?? "";
    return [...title.matchAll(/t\("(\w+)"\)/g)].map(([, key]) => key);
  });
  expect(keys.length).toBeGreaterThan(30);
  const stopped = [es, gl, en].flatMap((copy: Record<string, string>) =>
    keys.map((key) => copy[key]).filter((text) => text?.endsWith(".")),
  );
  expect(stopped).toEqual([]);
});
