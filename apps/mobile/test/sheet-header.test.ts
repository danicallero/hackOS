import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..");
/** They draw the sheet itself; every other file opens one through them. */
const SHELLS = [
  "components/app-sheet.tsx",
  "components/form-modal-sections.tsx",
  "components/schedule-form-parts.tsx",
  "components/sheet-scaffold.tsx",
  "components/titled-glass-sheet.tsx",
];

it("only the shells open a bare sheet, so every sheet shares one header (H55)", () => {
  const bare = ["app", "components"]
    .flatMap((folder) =>
      readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" }).map((name) =>
        join(folder, name),
      ),
    )
    .filter((file) => file.endsWith(".tsx"))
    .filter((file) => /\bSheetModal\b/.test(readFileSync(join(ROOT, file), "utf8")));
  expect(bare.sort()).toEqual(SHELLS);
});
