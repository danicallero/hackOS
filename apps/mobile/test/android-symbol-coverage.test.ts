import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

jest.mock("expo-symbols", () => ({ SymbolView: () => null }));
jest.mock("@/theme/colors", () => ({ colors: {} }));

const { androidSymbolName } = require("@/components/symbol");
const root = join(__dirname, "..");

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
});
