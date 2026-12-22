import { expect, test } from "@playwright/test";

// H20: the click that opens it must not count as the click that skips it.
test("a celebration holds, then leaves by itself or on a click", async ({ page }) => {
  await page.route("**/api/**", (route) => route.fulfill({ json: {} }));
  await page.goto("/design-system?view=celebration");
  const open = page.getByRole("button", { name: /Submit project|Entregar pro[yx]ecto/ });
  const celebration = page
    .getByRole("status")
    .filter({ hasText: /Project submitted|Pro[yx]ecto entregado/ });
  const elapsed = () =>
    celebration.evaluate((node) => Number(node.getAnimations()[0]?.currentTime));

  await open.click();
  await expect(celebration).toBeVisible();
  expect(await elapsed()).toBeLessThan(2000);
  await expect(celebration).toHaveCount(0);

  await open.click();
  await expect(celebration).toHaveCSS("opacity", "1");
  await page.mouse.click(5, 5);
  expect(await elapsed()).toBeGreaterThan(2300);
  await expect(celebration).toHaveCount(0);
});
