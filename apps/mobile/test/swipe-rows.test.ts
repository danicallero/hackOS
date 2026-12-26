import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..");

it("only the shared rows swipe, so a screen reader can do what a swipe does (H55)", () => {
  const swiping = ["app", "components"]
    .flatMap((folder) =>
      readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" }).map((name) =>
        join(folder, name),
      ),
    )
    .filter((file) => file.endsWith(".tsx"))
    .filter((file) => readFileSync(join(ROOT, file), "utf8").includes("ReanimatedSwipeable"));
  expect(swiping.sort()).toEqual([
    "components/schedule-swipe-row.tsx",
    "components/swipe-action-row.tsx",
  ]);
});
