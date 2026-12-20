import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("hackos-language", "en");
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  });
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    if (path === "/api/me") {
      return route.fulfill({
        json: {
          ...shellUser,
          capabilities: [CAPABILITIES.QUEUE_ADMIN, CAPABILITIES.QUEUE_OPERATE],
        },
      });
    }
    if (path === "/api/realtime/stream") {
      return route.fulfill({ contentType: "text/event-stream", body: ": ready\n\n" });
    }
    if (path === "/api/queue/rooms") {
      return route.fulfill({
        json: [
          {
            id: 7,
            name: "North room",
            location: "First floor",
            status: "paused",
            enterprise_id: null,
            enterprise_name: null,
          },
          {
            id: 8,
            name: "South workshop room",
            location: "Ground floor, east entrance",
            status: "active",
            enterprise_id: 10,
            enterprise_name: "Open Innovation Lab",
          },
        ],
      });
    }
    if (path === "/api/enterprises") {
      return route.fulfill({ json: { enterprises: [{ id: 10, name: "Open Innovation Lab" }] } });
    }
    if (path === "/api/tv/rooms") return route.fulfill({ json: [] });
    return route.fulfill({ json: {} });
  });
});

for (const entry of ["/queue/rooms", "/queue?tab=configuration"]) {
  test(`room configuration remains interactive at ${entry} (H29, H46)`, async ({ page }) => {
    if (test.info().project.name === "mobile-chromium" && entry === "/queue/rooms") {
      await page.setViewportSize({ width: 320, height: 800 });
    }
    await page.goto(entry);
    const create = page.getByRole("button", { name: "Create room", exact: true });
    await expect(create).toHaveCount(1);
    if (test.info().project.name === "mobile-chromium") {
      const sidebar = page.getByRole("button", { name: "Toggle sidebar", exact: true });
      const sidebarBounds = await sidebar.boundingBox();
      const createBounds = await create.boundingBox();
      expect(sidebarBounds).not.toBeNull();
      expect(createBounds).not.toBeNull();
      expect(Math.abs(sidebarBounds!.y - createBounds!.y)).toBeLessThan(2);
      const header = page.locator("header").filter({ has: create });
      const headerBounds = await header.boundingBox();
      expect(headerBounds).not.toBeNull();
      expect(
        Math.abs(createBounds!.x + createBounds!.width - headerBounds!.x - headerBounds!.width),
      ).toBeLessThan(2);
      for (const text of [
        "North room",
        "First floor",
        "South workshop room",
        "Ground floor, east entrance",
        "Open Innovation Lab",
      ]) {
        const field = page.getByText(text, { exact: true }).filter({ visible: true });
        await expect(field).toBeVisible();
        expect(await field.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
          true,
        );
      }
      if (entry.includes("?")) {
        const tabs = page.getByRole("navigation", { name: "Queue operations" });
        expect(await tabs.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
          true,
        );
      }
      await page.screenshot({
        path: test.info().outputPath("mobile-room-configuration.png"),
        animations: "disabled",
        style: "nextjs-portal { visibility: hidden }",
      });
      await create.click();
      const editor = page.getByRole("dialog", { name: "Create room", exact: true });
      await expect(editor).toBeVisible();
      await editor.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(create).toBeFocused();
    }
    // docs/ui-standard.md §3: the row opens the room's side panel; nothing is edited in place.
    const opener = page.getByRole("button", { name: "North room", exact: true });
    if (test.info().project.name === "chromium" && entry.includes("?")) {
      await expect(opener).toBeVisible();
      await page.screenshot({
        path: test.info().outputPath("desktop-room-table.png"),
        animations: "disabled",
        style: "nextjs-portal { visibility: hidden }",
      });
    }
    if (test.info().project.name !== "mobile-chromium") {
      await opener.click();
      const panel = page.getByRole("dialog", { name: "North room" });
      await expect(panel.getByRole("textbox", { name: "Name", exact: true })).toHaveValue(
        "North room",
      );
      await page.keyboard.press("Escape");
      await expect(panel).toHaveCount(0);
      await expect(opener).toBeFocused();
    }
    await expect(
      page.getByText("North room", { exact: true }).filter({ visible: true }),
    ).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${entry.replace("?", "\\?")}$`));
  });
}

test("legacy judging window URL redirects to event settings (H39)", async ({ page }) => {
  await page.goto("/queue/rooms?tab=window");
  await expect(page).toHaveURL(/\/settings\/event\?tab=dates$/);
});

test("room actions open the side panel and confirm deletion (H29, H46)", async ({ page }) => {
  let deleteRequests = 0;
  await page.route("**/api/queue/rooms/7", async (route) => {
    if (route.request().method() === "PATCH") {
      expect(route.request().postDataJSON()).toEqual({
        name: "North room",
        location: "Second floor",
      });
      return route.fulfill({ json: { location: "Second floor" } });
    }
    expect(route.request().method()).toBe("DELETE");
    deleteRequests += 1;
    await route.fulfill({ json: { ok: true } });
  });
  await page.goto("/queue?tab=configuration");
  const narrow = test.info().project.name === "mobile-chromium";
  const opener = page.getByRole("button", { name: "North room", exact: true });
  const actions = narrow
    ? page.getByRole("button", { name: "Actions for North room" })
    : page.getByRole("row").filter({ has: opener }).getByRole("button", { name: "More actions" });
  await opener.press("Enter");
  const panel = page.getByRole("dialog", { name: "North room" });
  await expect(panel.getByRole("textbox", { name: "Name", exact: true })).toHaveValue("North room");
  await expect(panel.getByText("Paused", { exact: true })).toBeVisible();
  const location = panel.getByRole("textbox", { name: "Location", exact: true });
  await location.fill("Second floor");
  await panel.getByRole("button", { name: "Save room", exact: true }).click();
  await expect(
    page.getByText("Second floor", { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await expect(opener).toBeFocused();

  await actions.click();
  await page.getByRole("menuitem", { name: "Delete room" }).click();
  const confirmation = page.getByRole("alertdialog", { name: "Delete room" });
  await expect(confirmation).toContainText("North room");
  await confirmation.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(deleteRequests).toBe(0);
  await expect(actions).toBeFocused();

  await actions.click();
  await page.getByRole("menuitem", { name: "Delete room" }).click();
  await confirmation.getByRole("button", { name: "Delete room", exact: true }).click();
  await expect(actions).toHaveCount(0);
  expect(deleteRequests).toBe(1);
});

test("Judging shows an empty state when the room lookup returns no rooms (H29)", async ({
  page,
}) => {
  await page.route("**/api/queue/rooms", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/challenges", (route) => route.fulfill({ json: { challenges: [] } }));
  await page.goto("/judging");
  await expect(page.getByText("No judging rooms available", { exact: true })).toBeVisible();
});
