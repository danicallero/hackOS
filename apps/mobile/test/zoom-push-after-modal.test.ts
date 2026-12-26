import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * #1948: jest cannot run UIKit, so this guards the installed native source instead. Without the
 * layout, a modal presented over a pending push leaves an interactor that crashes the next zoom.
 */
test("a stack starts its pending transition before a modal covers it (H55)", () => {
  const root = dirname(require.resolve("react-native-screens/package.json"));
  const stack = readFileSync(join(root, "ios/RNSScreenStack.mm"), "utf8");
  const modals = stack.slice(stack.indexOf("- (void)setModalViewControllers:"));
  const layout = modals.indexOf("[self->_controller.view layoutIfNeeded];");
  const present = modals.indexOf("[previous presentViewController:next");

  expect(present).toBeGreaterThan(-1);
  expect(layout).toBeGreaterThan(-1);
  expect(layout).toBeLessThan(present);
});
