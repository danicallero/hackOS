import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react-native";
import { Platform, StyleSheet } from "react-native";
import { SymbolView } from "@/components/symbol";
import { ANDROID_SYMBOL_NAMES, reminderSymbol, type SymbolName } from "@/lib/symbol-names";
import { glyphOutline } from "../font-glyphs";

interface Drawing {
  name: { android: string };
  weight?: { android?: { name: string } } | string;
}

let mounts = 0;
jest.mock("expo-symbols", () => {
  const { useEffect } = jest.requireActual("react");
  const { View } = jest.requireActual("react-native");
  return {
    SymbolView: (props: object) => {
      // expo-symbols loads its font on mount only.
      useEffect(() => {
        mounts += 1;
      }, []);
      return <View {...props} testID="drawing" />;
    },
  };
});

const expoSymbols = join(__dirname, "../../node_modules/expo-symbols");
const symbols: Record<string, number> = JSON.parse(
  readFileSync(join(expoSymbols, "src/android/symbols.json"), "utf8"),
);
const outlined = readFileSync(
  join(
    realpathSync(expoSymbols),
    "../@expo-google-fonts/material-symbols/400Regular/MaterialSymbols_400Regular.ttf",
  ),
);
const filled = readFileSync(join(__dirname, "../../assets/fonts/MaterialSymbolsFilled.ttf"));

async function drawnOutline(name: SymbolName) {
  const view = await render(<SymbolView name={name} />);
  const props = screen.getByTestId("drawing", { includeHiddenElements: true }).props as Drawing;
  const custom = typeof props.weight === "object" ? props.weight.android : undefined;
  await view.unmount();
  return glyphOutline(custom ? filled : outlined, symbols[props.name.android]!);
}

// Material Symbols draws `support` and `construction` alike filled or not.
const NO_FILLED_FORM = ["lifepreserver.fill", "hammer.fill", "wrench.and.screwdriver.fill"];

const pairs = (Object.keys(ANDROID_SYMBOL_NAMES) as SymbolName[]).flatMap((name) => {
  const plain = name.replace(/\.(fill|slash)(?=\.|$)/, "") as SymbolName;
  return plain !== name && plain in ANDROID_SYMBOL_NAMES && !NO_FILLED_FORM.includes(name)
    ? [[plain, name] as const]
    : [];
});

describe("H55: a symbol that says a state differs from its plain one on Android", () => {
  beforeEach(() => {
    jest.replaceProperty(Platform, "OS", "android");
  });

  it.each(pairs)("%s and %s are different drawings", async (plain, fill) => {
    expect(await drawnOutline(fill)).not.toEqual(await drawnOutline(plain));
  });

  it("a reminder that is on is not drawn like one that is off, nor like a plain filled bell (H48)", async () => {
    const on = await drawnOutline(reminderSymbol(true));
    expect(on).not.toEqual(await drawnOutline(reminderSymbol(false)));
    expect(on).not.toEqual(await drawnOutline("bell.fill"));
  });

  it("has a glyph for every filled name", async () => {
    for (const name of Object.keys(ANDROID_SYMBOL_NAMES) as SymbolName[]) {
      if (/\.fill(\.|$)/.test(name)) expect((await drawnOutline(name)).length).toBeGreaterThan(0);
    }
  });

  it("draws again when a symbol fills, so its font loads", async () => {
    const view = await render(<SymbolView name="bell" />);
    const before = mounts;
    await view.rerender(<SymbolView name="bell.fill" />);
    expect(mounts).toBe(before + 1);
  });
});

it("keeps the bell of a reminder that is on as large as the others on iOS (H48)", async () => {
  jest.replaceProperty(Platform, "OS", "ios");
  await render(<SymbolView name={reminderSymbol(true)} size={20} />);
  const { style } = screen.getByTestId("drawing", { includeHiddenElements: true }).props;
  const { height, width, marginHorizontal } = StyleSheet.flatten(style);
  expect(height).toBe(20);
  expect(width).toBeGreaterThan(20);
  // It takes no more room in its row than a plain bell.
  expect(width + 2 * marginHorizontal).toBe(20);
});
