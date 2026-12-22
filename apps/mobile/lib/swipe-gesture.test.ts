/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Platform } from "react-native";
import { swipeGestureProps } from "./swipe-gesture";

const scroll = {} as never;
const os = Platform.OS;
afterEach(() => {
  Platform.OS = os;
});

it("makes the row compete with the list's scroll on Android only (#626)", () => {
  Platform.OS = "android";
  expect(swipeGestureProps(scroll)).toEqual({ dragOffsetFromLeft: 48, dragOffsetFromRight: -48 });
  Platform.OS = "ios";
  expect(swipeGestureProps(scroll)).toEqual({ simultaneousWith: scroll });
});

it("is what every swipeable row uses (#626)", () => {
  const components = join(__dirname, "..", "components");
  const missing = readdirSync(components, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".tsx"))
    .filter((name) => {
      const source = readFileSync(join(components, name), "utf8");
      const rows = source.match(/<Swipeable\b/g)?.length ?? 0;
      return rows !== (source.match(/\{\.\.\.swipeGestureProps\(/g)?.length ?? 0);
    });
  expect(missing).toEqual([]);
});
