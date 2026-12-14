import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";

const companies = Array.from({ length: 8 }, (_, i) => ({
  id: i + 1,
  name: i === 0 ? "Axencia para a Modernización Tecnolóxica de Galicia" : `Company ${i + 1}`,
  activities: [],
}));

// H68: a list opened from a short dialog is bounded by the window, never by the dialog.
for (const size of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`list in a short dialog is not squeezed at ${size.width}px`, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize(size);
    await page.addInitScript(() => {
      localStorage.setItem("hackos-language", "en");
      localStorage.setItem("hackos.cookie-notice.dismissed", "true");
    });
    await page.route("**/api/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/me/public-profile") return route.fallback();
      if (path === "/api/me")
        return route.fulfill({
          json: { ...shellUser, capabilities: [CAPABILITIES.SCHEDULE_MANAGE] },
        });
      if (path === "/api/schedule/sponsor-slots")
        return route.fulfill({
          json: {
            references: [],
            activities: [],
            slots: [
              {
                id: 1,
                startsAt: "2027-02-27T10:00:00.000Z",
                endsAt: "2027-02-27T11:00:00.000Z",
                location: null,
                claimedBy: null,
                content: null,
              },
            ],
          },
        });
      if (path === "/api/schedule/1/assignment-options")
        return route.fulfill({ json: { companies, emptyContent: null } });
      if (path === "/api/events/stream")
        return route.fulfill({ contentType: "text/event-stream", body: ": ready\n\n" });
      return route.fulfill({ json: {} });
    });
    await page.goto("/sponsor-logistics?tab=schedule");
    await page.getByRole("button", { name: /Free/ }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("combobox").click();
    await page.screenshot({ path: info.outputPath("overlay-list.png") });
    for (const option of await page.getByRole("option").all()) {
      await expect(option).toBeInViewport({ ratio: 1 });
      expect(
        await option.evaluate((node) => {
          const box = node.getBoundingClientRect();
          return node.contains(
            document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2),
          );
        }),
      ).toBe(true);
    }
    await expect(page.getByRole("option")).toHaveCount(companies.length + 1);
    await page.getByRole("option", { name: "Company 8", exact: true }).click();
    await expect(dialog.getByRole("combobox").first()).toContainText("Company 8");
  });
}
