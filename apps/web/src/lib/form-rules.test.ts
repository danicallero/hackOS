import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = resolve(process.cwd(), "src");

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path) ? [path] : [];
  });
}

const using = (pattern: RegExp) =>
  sources(SRC)
    .filter((path) => pattern.test(readFileSync(path, "utf8")))
    .map((path) => relative(SRC, path))
    .filter((path) => !path.startsWith("app/(public)/design-system/"))
    .sort();

describe("form rules (H72)", () => {
  // useForm alone would show "required" on leaving a blank field.
  it("creates every form with useAppForm", () => {
    expect(using(/\buseForm\b[^;]*from "react-hook-form"/)).toEqual(["hooks/use-app-form.ts"]);
  });

  // A file joins this list only when its switch applies at once; what waits for a button is a checkbox.
  it("keeps switches to settings that apply at once", () => {
    expect(using(/<Switch(Row)?\b/)).toEqual([
      "app/(app)/(home)/inbox/promotional-mail-section.tsx",
      "app/(app)/help-desk/hours/hours-editor.tsx",
      "app/(app)/permissions/grant-rules-panel.tsx",
      "app/(app)/queue/page.tsx",
      "app/(app)/settings/event/invites-tab.tsx",
      "components/common/form-rows.tsx",
    ]);
  });
});
