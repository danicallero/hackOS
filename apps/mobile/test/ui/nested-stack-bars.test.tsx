import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ComponentType } from "react";
import { StyleSheet } from "react-native";
import { type SideRegion, SideRegionProvider } from "@/lib/side-region";
import { renderMobile } from "./render";

type Options = { contentStyle?: object };
const mockStacks: Options[] = [];
const mockScreens: Record<string, Options> = {};

jest.mock("expo-router/stack", () => {
  const Stack = ({
    children,
    screenOptions,
  }: {
    children?: React.ReactNode;
    screenOptions: Options;
  }) => {
    mockStacks.push(screenOptions);
    return children ?? null;
  };
  Stack.Screen = ({ name, options }: { name: string; options?: Options }) => {
    mockScreens[name] = options ?? {};
    return null;
  };
  return { __esModule: true, Stack, default: Stack };
});
jest.mock("expo-router", () => ({ Slot: () => null }));
jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ language: "en", t: (key: string) => key }) }));
jest.mock("@/theme/colors", () => ({
  colors: new Proxy({}, { get: (_target, key) => (key === "__esModule" ? false : "black") }),
}));
jest.mock("@/lib/tabs", () => ({ isPadIdiom: () => false }));

const COLUMN: SideRegion = { edge: "right", size: 84 };
const OTHERS = join(__dirname, "../../app/(tabs)/others");
const nested = readdirSync(OTHERS).filter((name) => {
  const layout = join(OTHERS, name, "_layout.tsx");
  return existsSync(layout) && readFileSync(layout, "utf8").includes("<Stack");
});

async function renderLayout(path: string) {
  const Layout = require(path).default as ComponentType;
  await renderMobile(
    <SideRegionProvider value={COLUMN}>
      <Layout />
    </SideRegionProvider>,
    { insets: { top: 0, right: COLUMN.size } },
  );
}

beforeEach(() => {
  mockStacks.length = 0;
  for (const name of Object.keys(mockScreens)) delete mockScreens[name];
});

/** iOS moves a bar into the side column only when it spans the window (H55, #1915). */
describe("a stack nested in Others beside a side column", () => {
  it("covers the nested stacks there are", () => {
    expect(nested).toEqual(expect.arrayContaining(["operations", "people", "team"]));
  });

  it.each(nested)("%s: the parent leaves the bar the whole window", async (name) => {
    await renderLayout(join(OTHERS, "_layout"));
    expect(StyleSheet.flatten(mockScreens[name]?.contentStyle)).toMatchObject({
      paddingLeft: 0,
      paddingRight: 0,
    });
  });

  it.each(nested)("%s: its own screens keep clear of the column", async (name) => {
    await renderLayout(join(OTHERS, name, "_layout"));
    expect(StyleSheet.flatten(mockStacks[0]?.contentStyle)).toMatchObject({
      paddingRight: COLUMN.size,
    });
  });
});
