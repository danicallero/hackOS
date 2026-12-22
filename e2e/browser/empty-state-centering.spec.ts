import { expect, test } from "@playwright/test";

// H55: a drawing and its text share the centre of the section, column or panel that holds them.
test("empty states are centred in their container at every width", async ({ page }) => {
  await page.route("**/api/**", (route) => route.fulfill({ json: {} }));
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/design-system?view=empty-state");
    const states = page.locator('[data-slot="empty-state"]');
    await expect(states.first()).toBeVisible();
    const offsets = await states.evaluateAll((nodes) =>
      nodes.flatMap((node) => {
        const centre = (box: DOMRect) => box.left + box.width / 2;
        const parent = node.parentElement as HTMLElement;
        // A grid cell is narrower than the grid, so there the state itself marks the column.
        const holder = getComputedStyle(parent).display === "grid" ? node : parent;
        return [...node.children].map((child) =>
          Math.abs(centre(child.getBoundingClientRect()) - centre(holder.getBoundingClientRect())),
        );
      }),
    );
    expect(offsets.length).toBeGreaterThan(3);
    expect(Math.max(...offsets)).toBeLessThanOrEqual(1);
  }
});
