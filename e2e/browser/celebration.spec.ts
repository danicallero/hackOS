import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/** Read in the page: on a slow machine the celebration can end before another call arrives. */
async function elapsedAfter(page: Page, click: () => Promise<void>) {
  await page.evaluate(() => {
    const elapsed = new Promise<number>((resolve) => {
      const read = () =>
        resolve(
          Number(document.querySelector(".celebration")?.getAnimations()[0]?.currentTime ?? 0),
        );
      window.addEventListener("click", () => setTimeout(read), { once: true });
    });
    Object.assign(window, { elapsed: { value: elapsed } });
  });
  await click();
  return page.evaluate(() => Reflect.get(window, "elapsed").value as Promise<number>);
}

// H20: the click that opens it must not count as the click that skips it.
test("a celebration holds, then leaves by itself or on a click", async ({ page }) => {
  await page.route("**/api/**", (route) => route.fulfill({ json: {} }));
  await page.goto("/design-system?view=celebration");
  const open = page.getByRole("button", { name: /Submit project|Entregar pro[yx]ecto/ });
  const celebration = page
    .getByRole("status")
    .filter({ hasText: /Project shipped|Pro[yx]ecto entregado/ });

  expect(await elapsedAfter(page, () => open.click())).toBeLessThan(2000);
  await expect(celebration).toBeVisible();
  await expect(celebration).toHaveCount(0);

  await open.click();
  await expect(celebration).toHaveCSS("opacity", "1");
  expect(await elapsedAfter(page, () => page.mouse.click(5, 5))).toBeGreaterThan(2300);
  await expect(celebration).toHaveCount(0);
});
