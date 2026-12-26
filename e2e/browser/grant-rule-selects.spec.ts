import { expect, test } from "./fixtures";
import { stubRolesPage } from "./roles-page";

// H8
for (const width of [390, 1440]) {
  test(`grant rule dropdowns stay usable at ${width}px`, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width, height: 1000 });
    await stubRolesPage(page, ["Coordinator", "Participant"], {
      enterprises: [{ id: 1, name: "Sponsor" }],
    });
    await page.goto("/permissions?role=1&tab=grantRules");
    await page.getByRole("button", { name: "Create rule", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Create rule", exact: true });

    const dialogElement = await dialog.elementHandle();
    async function choose(label: string, name: string, keyboard = false) {
      const trigger = dialog.getByRole("combobox", {
        name: new RegExp(`^${label}(?: \\(Required\\))?$`),
      });
      const triggerElement = await trigger.elementHandle();
      const before = await triggerElement?.boundingBox();
      if (keyboard) {
        await trigger.focus();
        await page.keyboard.press("ArrowDown");
      } else await trigger.click();
      const option = page.getByRole("option", { name, exact: true });
      await expect(option).toBeInViewport();
      expect(await dialogElement?.evaluate((node) => node.scrollLeft)).toBe(0);
      const after = await triggerElement?.boundingBox();
      expect(after?.x).toBeCloseTo(before?.x ?? 0, 0);
      if (label === "Change")
        await page.screenshot({ path: info.outputPath("grant-rule-trigger.png") });
      expect(
        await option.evaluate((node) => {
          const box = node.getBoundingClientRect();
          return node.contains(
            document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2),
          );
        }),
      ).toBe(true);
      if (keyboard) await page.keyboard.press("Enter");
      else await option.click();
      await expect(trigger).toContainText(name);
      await expect(trigger).toBeFocused();
    }
    await choose("Applies when", "Something changes in a company", true);
    await choose("Change", "Sponsor linked to a company");
    await choose("Action", "Revoke");
    await choose("Company", "Sponsor");
    await choose("Applies when", "A role is assigned");
    await choose("Assigned role", "Participant");
    await expect(dialog.getByRole("combobox", { name: "Company", exact: true })).toHaveCount(0);
    await page.screenshot({ path: info.outputPath("grant-rule-role.png") });
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(dialog).toBeHidden();
  });
}
