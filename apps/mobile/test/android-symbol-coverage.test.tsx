import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react-native";
import { Platform } from "react-native";
import { SymbolView } from "@/components/symbol";
import { ANDROID_SYMBOL_NAMES } from "@/lib/symbol-names";

jest.mock("expo-font", () => ({ loadAsync: () => Promise.resolve() }));
jest.mock("../node_modules/expo-symbols/build/utils.ios.js", () => ({
  getFont: () => ({ name: "symbols", font: 1 }),
}));
// Jest resolves the iOS build; Android draws with the plain one.
jest.mock("expo-symbols", () =>
  jest.requireActual("../node_modules/expo-symbols/build/SymbolView.js"),
);

const root = join(__dirname, "..");
// The glyphs expo-symbols can draw: a name outside this list renders blank.
const glyphs: Record<string, number> = JSON.parse(
  readFileSync(join(root, "node_modules/expo-symbols/src/android/symbols.json"), "utf8"),
);

describe("Android symbols (H55)", () => {
  it("only aliases Material Symbols that exist", () => {
    const aliases = Object.values(ANDROID_SYMBOL_NAMES);
    expect(aliases.length).toBeGreaterThan(100);
    expect(aliases.filter((name) => !(name in glyphs))).toEqual([]);
  });

  it("does not compile a name with no Android drawing", () => {
    // @ts-expect-error
    const missing = <SymbolView name="future.symbol" />;
    expect(missing).toBeTruthy();
  });

  it("keeps the size of its box when the system text is larger", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    await render(<SymbolView name="square.and.pencil" size={20} tintColor="black" />);
    const glyph = await screen.findByText(String.fromCodePoint(glyphs.edit_square as number), {
      includeHiddenElements: true,
    });
    expect(glyph.props.allowFontScaling).toBe(false);
  });
});
