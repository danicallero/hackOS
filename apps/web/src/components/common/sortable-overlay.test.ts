import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const root = join(__dirname, "../..");

it("sortable rows are never scaled into each other (H11, H55)", () => {
  const offenders = readdirSync(root, { recursive: true, encoding: "utf8" }).filter(
    (file) =>
      file.endsWith(".tsx") && readFileSync(join(root, file), "utf8").includes("CSS.Transform."),
  );
  expect(offenders).toEqual([]);
});

it("every drag preview goes through SortableOverlay (H11, H55)", () => {
  const offenders = readdirSync(root, { recursive: true, encoding: "utf8" }).filter(
    (file) =>
      file.endsWith(".tsx") &&
      !file.endsWith("components/common/drag-handle.tsx") &&
      readFileSync(join(root, file), "utf8").includes("<DragOverlay"),
  );
  expect(offenders).toEqual([]);
});

it("every reorderable list speaks the reader's language through SortableArea (H11, H72)", () => {
  // The file viewer docks to a side instead of sorting, and has its own announcements.
  const own = [
    "components/common/sortable-area.tsx",
    "components/applications/review-file-docking.tsx",
  ];
  const offenders = readdirSync(root, { recursive: true, encoding: "utf8" }).filter(
    (file) =>
      file.endsWith(".tsx") &&
      !own.some((name) => file.endsWith(name)) &&
      readFileSync(join(root, file), "utf8").includes("<DndContext"),
  );
  expect(offenders).toEqual([]);
});
