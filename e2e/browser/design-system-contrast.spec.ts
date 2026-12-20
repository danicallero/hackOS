import AxeBuilder from "@axe-core/playwright";
import { DESIGN_SYSTEM_ENTRIES } from "../../apps/web/src/app/(public)/design-system/registry";
import { expect, shellUser, test } from "./fixtures";

// H72, H55: every design-system view keeps text contrast in both themes, so a token or a
// component fixed for one theme cannot silently break the other.
for (const theme of ["light", "dark"] as const) {
  test.describe(`design-system contrast, ${theme}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.addInitScript((value) => {
        localStorage.setItem("theme", value);
        localStorage.setItem("hackos.cookie-notice.dismissed", "true");
      }, theme);
      await page.route("**/api/me", (route) =>
        route.fulfill({ contentType: "application/json", body: JSON.stringify(shellUser) }),
      );
    });

    for (const entry of DESIGN_SYSTEM_ENTRIES) {
      test(`${entry.id} has no contrast violations`, async ({ page }) => {
        await page.goto(`/design-system?view=${entry.id}`);
        await expect(page.getByRole("main")).toBeVisible();
        const { violations } = await new AxeBuilder({ page })
          .include("main")
          .withRules(["color-contrast"])
          .analyze();
        expect(
          violations.flatMap((violation) => violation.nodes.map((node) => node.target.join(" "))),
        ).toEqual([]);
      });
    }
  });
}
