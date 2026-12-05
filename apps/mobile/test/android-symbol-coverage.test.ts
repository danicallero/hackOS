import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

jest.mock("expo-symbols", () => ({ SymbolView: () => null }));
jest.mock("@/theme/colors", () => ({ colors: {} }));

const { androidSymbolName } = require("@/components/symbol");
const root = join(__dirname, "..");
// The glyphs expo-symbols can draw: a name outside this list renders blank.
const glyphs: Record<string, number> = JSON.parse(
  readFileSync(join(root, "node_modules/expo-symbols/src/android/symbols.json"), "utf8"),
);

const sources = (dir: string): string[] =>
  readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return sources(path);
    return path.endsWith(".tsx") ? [path] : [];
  });

describe("Android symbols (H55)", () => {
  it("maps every symbol written as an icon in a screen", () => {
    const literal = /(?:\bicon[=:]\s*|<SymbolView\s+name=)"([a-z0-9.]+)"/g;
    const missing = [...sources("app"), ...sources("components")].flatMap((path) =>
      [...readFileSync(join(root, path), "utf8").matchAll(literal)]
        .map((match) => match[1] as string)
        .filter((name) => !androidSymbolName(name))
        .map((name) => `${path}: ${name}`),
    );
    expect(missing).toEqual([]);
  });

  it("only aliases Material Symbols that exist", () => {
    const map = readFileSync(join(root, "components/symbol.tsx"), "utf8")
      .split("const ANDROID_SYMBOL_NAMES = {")[1]
      ?.split("\n}")[0];
    const aliases = [...(map ?? "").matchAll(/:\s*"([a-z0-9_]+)"/g)].map(
      (match) => match[1] as string,
    );
    expect(aliases.length).toBeGreaterThan(100);
    expect(aliases.filter((name) => !(name in glyphs))).toEqual([]);
  });
});
