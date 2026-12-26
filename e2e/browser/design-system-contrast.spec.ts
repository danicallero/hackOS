import AxeBuilder from "@axe-core/playwright";
import { DESIGN_SYSTEM_ENTRIES } from "../../apps/web/src/lib/design-system-registry";
import { expect, shellUser, test } from "./fixtures";

// H72, H55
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
        const parts = page.getByRole("tablist", { name: "Parts of the page" }).getByRole("tab");
        for (let part = 0; part < Math.max(1, await parts.count()); part += 1) {
          if (part > 0) await parts.nth(part).click();
          const { violations } = await new AxeBuilder({ page })
            .include("main")
            // Disabled values are exempt (WCAG 1.4.3), and axe only knows it of the control itself.
            .exclude('[data-slot="multi-select-value"]:has(:disabled)')
            .withRules(["color-contrast"])
            .analyze();
          expect(
            violations.flatMap((violation) => violation.nodes.map((node) => node.target.join(" "))),
          ).toEqual([]);
        }
      });
    }
  });
}
