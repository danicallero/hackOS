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

  it.each(sources)("$file replaces no method of a class it does not own (#1997)", ({ source }) => {
    expect(source).not.toMatch(/class_replaceMethod|method_setImplementation|method_exchange/);
  });

  it.each(sources)("$file waits to be told instead of polling (#1997)", ({ source }) => {
    expect(source).not.toMatch(/makeTimerSource|scheduledTimer|CADisplayLink|postDelayed/);
  });

  it("the tab bar takes touches only on its glass", () => {
    expect(read("system-tab-bar/ios/SystemTabBarView.swift")).toContain("override func hitTest");
  });

  it("the fold is reported only when it changes", () => {
    expect(read("fold-region/ios/FoldRegionModule.swift")).toContain("sentPose?.isEqual(to: pose)");
  });
});

describe("the native back button (H55, #1974)", () => {
  const [file] = globSync("react-native-screens@*.patch", { cwd: PATCHES });
  const patch = readFileSync(join(PATCHES, file as string), "utf8");

  it("keeps its name in iPhone Duo's side bar", () => {
    expect(patch).toContain("+      backBarButtonItem.accessibilityLabel = resolvedBackTitle;");
  });

  it("never gets a title, which UIKit would draw beside the chevron over the page's own", () => {
    expect(patch).toContain("+      backBarButtonItem = [UIBarButtonItem new];");
  });
});
