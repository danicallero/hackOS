// Shrink-to-fit text ratchet for apps/mobile (R55): `adjustsFontSizeToFit` and `minimumFontScale`
// measure at runtime and, inside rows, animated layouts or columns sized before their text, freeze
// at a tiny size. Only the files below may use them, each for a reason that still holds.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = new URL("../apps/mobile/", import.meta.url).pathname;
const CHROME = "single-line chrome label in a fixed control, not in a list row or animated layout";
const allowed = {
  "components/native-ui.tsx": CHROME,
  "components/wallet-immersive.tsx": CHROME,
  "components/activity-scanner-screen.tsx": CHROME,
  "components/diary-note-editor.tsx": CHROME,
  "components/file-viewer.tsx": CHROME,
  "components/segmented-control.tsx": CHROME,
  "components/router-tabs.tsx": CHROME,
  "components/scanner-action-button.tsx": CHROME,
  "components/liquid-dock-row.tsx": CHROME,
  "components/activity-actions.tsx": CHROME,
  "components/reminders-view.tsx": "time column sized from the widest time by useTimeColumnWidth",
};

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else if (/\.tsx?$/.test(name) && !/\.test\./.test(name)) yield path;
  }
}

const failures = [];
for (const dir of ["app", "components", "lib"]) {
  for (const file of walk(join(root, dir))) {
    const name = relative(root, file);
    if (name in allowed) continue;
    if (/adjustsFontSizeToFit|minimumFontScale/.test(readFileSync(file, "utf8")))
      failures.push(name);
  }
}
if (failures.length) {
  console.error(
    `Shrink-to-fit text in apps/mobile (R55); pin a size from the type scale and give the column a fixed width, or justify the file in scripts/check-font-shrink.mjs:\n${failures.join("\n")}`,
  );
  process.exit(1);
}
console.log("Mobile text: no shrink-to-fit outside the allowlist.");
