import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(__dirname, "..");
// These four lift a floating button or a whole sheet together with the page.
const LIFTS_MORE_THAN_THE_PAGE = [
  "components/app-sheet.tsx",
  "components/delete-account-screen.tsx",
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
