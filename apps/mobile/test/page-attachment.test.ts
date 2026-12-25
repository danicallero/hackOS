import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

const ios = join(dirname(require.resolve("react-native-screens/package.json")), "ios");
const read = (file: string) => readFileSync(join(ios, file), "utf8");

/** #1987: jest cannot run UIKit, so these guard the installed native source instead. */
describe("a page entering the window (H55)", () => {
  test("no immediate state update skips the wait", () => {
    // The gamma components are left out of the build.
    const sources = readdirSync(ios, { recursive: true, encoding: "utf8" }).filter(
      (file) => file.endsWith(".mm") && !file.startsWith("gamma/"),
    );
    const senders = sources.filter((file) => read(file).includes("unstable_Immediate"));
    const unheld = senders.filter((file) =>
      read(file)
        .split("unstable_Immediate")
        .slice(0, -1)
        .some(
          (before) => !before.slice(-300).includes("[RNSPageAttachment performWhenAttached:^{"),
        ),
    );

    expect(senders).toContain("RNSScreenStackHeaderSubview.mm");
    expect(unheld).toEqual([]);
  });

  test.each([
    "RNSScreen.mm",
    "tabs/screen/RNSTabsScreenComponentView.mm",
  ])("%s says when it enters and when it is in", (file) => {
    expect(read(file)).toContain("[RNSPageAttachment page:self willMoveToWindow:newWindow];");
    expect(read(file)).toContain("[RNSPageAttachment pageDidMoveToWindow:self];");
  });
});
