import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";

const MODULES = join(__dirname, "../modules");
const hosts = globSync("*/ios/**/*.swift", { cwd: MODULES })
  .map((file) => ({ file, source: readFileSync(join(MODULES, file), "utf8") }))
  .filter(({ source }) => source.includes(".addChild(controller)"));

/** #1923: jest cannot run UIKit, so this guards the native source instead. */
describe("view controllers our iOS modules host (H55)", () => {
  it("finds the side tab bar", () => {
    expect(hosts.map(({ file }) => file)).toContain("system-tab-bar/ios/SystemSideBarView.swift");
  });

  it.each(hosts)("$file never passes an empty size to its controller", ({ source }) => {
    expect(source).toContain("controller.view.autoresizingMask = []");
    expect(source.match(/controller\.view\.autoresizingMask/g)).toHaveLength(1);
    expect(source.match(/controller\.view\.frame = /g)).toHaveLength(1);
    expect(source).toMatch(
      /guard !bounds\.isEmpty else \{ return \}\s+controller\.view\.frame = bounds/,
    );
  });

  it.each(hosts)("$file attaches its controller at layout, not on entering the window", ({
    source,
  }) => {
    const entering = source.split("override func didMoveToWindow() {")[1]?.split("\n  }")[0];
    expect(entering).toContain("setNeedsLayout()");
    expect(entering).not.toContain("attachController");
  });
});
