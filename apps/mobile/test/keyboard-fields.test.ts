import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(__dirname, "..");
// These lift a floating button, a dialog or a whole sheet together with the page.
const LIFTS_MORE_THAN_THE_PAGE = [
  "components/alert-host.tsx",
  "components/app-sheet.tsx",
  "components/onboarding-journey-screen.tsx",
  "components/wash-page.tsx",
];

const SOURCES = ["app", "components"].flatMap((folder) =>
  readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".tsx") && !name.includes(".test."))
    .map((name) => join(ROOT, folder, name)),
);

function filesWith(pattern: RegExp) {
  return SOURCES.filter((file) => pattern.test(readFileSync(file, "utf8")))
    .map((file) => relative(ROOT, file))
    .sort();
}

it("every text field is the one that follows its page (H55)", () => {
  expect(filesWith(/import [^;]*\bTextInput\b[^;]*from "react-native";/)).toEqual([
    "components/ink-text-input.tsx",
  ]);
});

it("every form scrolls clear of the keyboard on both platforms (H55)", () => {
  expect(filesWith(/automaticallyAdjustKeyboardInsets/)).toEqual([
    "components/keyboard-scroll-view.tsx",
  ]);
  expect(filesWith(/<KeyboardAvoidingView/)).toEqual(LIFTS_MORE_THAN_THE_PAGE);
});

it("a page with a text field scrolls in the shared view (H55, #1977)", () => {
  const plain = filesWith(/<ScrollView\b/);
  const typed = filesWith(/<InkTextInput\b/).filter((file) => plain.includes(file));
  expect(typed).toEqual([
    "components/alert-host.tsx", // Scrolls only its text.
    "components/presence-management.tsx", // Inside a sheet, which lifts itself.
    "components/schedule-form-parts.tsx", // The preview, which has no field.
  ]);
});
