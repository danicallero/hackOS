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
