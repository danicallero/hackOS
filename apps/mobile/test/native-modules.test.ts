import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";

const MODULES = join(__dirname, "../modules");
const PATCHES = join(__dirname, "../../../patches");
const read = (file: string) => readFileSync(join(MODULES, file), "utf8");
const sources = globSync("*/ios/**/*.swift", { cwd: MODULES }).map((file) => ({
  file,
  source: read(file),
}));

/** Jest cannot run UIKit, so these guard the native source (H55, #1974). */
describe("our own iOS modules", () => {
  it.each(sources)("$file never makes the JS thread wait for the main one", ({ source }) => {
    expect(source).not.toContain("DispatchQueue.main.sync");
  });

  it.each(
    sources.filter(({ source }) => source.includes("isKeyWindow")),
  )("$file does not take an alert's window for the app's", ({ source }) => {
    expect(source).toContain("windowLevel == .normal");
  });

  it("the tab bar takes touches only on its glass", () => {
    expect(read("system-tab-bar/ios/SystemTabBarView.swift")).toContain("override func hitTest");
  });

  it("the fold is reported only when it changes", () => {
    expect(read("fold-region/ios/FoldRegionModule.swift")).toContain("sentPose?.isEqual(to: pose)");
  });
});

it("the back button keeps its name in iPhone Duo's side bar (H55, #1974)", () => {
  const [patch] = globSync("react-native-screens@*.patch", { cwd: PATCHES });
  expect(readFileSync(join(PATCHES, patch as string), "utf8")).toContain(
    "+      backBarButtonItem.accessibilityLabel = resolvedBackTitle;",
  );
});
