import { readFileSync } from "node:fs";
import { join } from "node:path";

const source = readFileSync(
  join(__dirname, "../modules/scroll-edge-container/ios/ScrollEdgeContainerModule.swift"),
  "utf8",
);

/** #1989: jest cannot run UIKit, so this guards the native source instead. */
test("the pinned date is chosen from layout positions, without React Native's sticky transform (H47)", () => {
  const contentY = source.split("private func contentY")[1]?.split("private func")[0];
  expect(contentY).toContain("current.center.y");
  expect(contentY).not.toContain("current.frame");
});

describe("what places a pinned date again (H45, H47, #2018)", () => {
  const between = (start: string, end: string) => source.split(start)[1]?.split(end)[0] ?? "";

  it.each([
    ["contentOffset", "updatePinnedProtection()"],
    ["contentInset", "updatePinnedProtection()"],
    // React Native sizes the content before it moves the rows: placed there, the date kept the old spot.
    ["contentSize", "setNeedsLayout()"],
  ])("a change of the list's %s", (property, placing) => {
    expect(between(`scrollView.observe(\\.${property},`, "}\n")).toContain(`self?.${placing}`);
  });

  it("the ground behind the date goes to the pin line with it", () => {
    const placing = between("private func updatePinnedProtection", "private func clearPinned");
    expect(placing).toContain("ground.frame = CGRect(x: 0, y: offsetY + pinnedY - naturalY,");
    expect(between("private func clearPinned", "\n  }")).toContain("ground.frame = bounds");
  });
});
