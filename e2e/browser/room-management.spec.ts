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
            queue_name: "Smart harbour",
          },
        ],
      });
    }
    if (path === "/api/enterprises") {
      return route.fulfill({ json: { enterprises: [{ id: 10, name: "Open Innovation Lab" }] } });
    }
    if (path === "/api/queue/rooms/views") return route.fulfill({ json: [] });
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
        "Smart harbour",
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
    // docs/design/ui-standard.md §3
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
      await expect(panel.getByRole("textbox", { name: "Name — English" })).toHaveValue(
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
  const north = {
    id: 7,
    name: "North room",
    location: "First floor",
    status: "paused",
    enterprise_id: null as number | null,
    enterprise_name: null as string | null,
  };
  await page.route("**/api/queue/rooms", (route) => route.fulfill({ json: [north] }));
  await page.route("**/api/queue/rooms/7", async (route) => {
    if (route.request().method() === "PATCH") {
      expect(route.request().postDataJSON()).toEqual({
        nameI18n: { en: "North room", es: "", gl: "" },
        locationI18n: { en: "Second floor", es: "", gl: "" },
        enterpriseId: 10,
      });
      Object.assign(north, {
        location: "Second floor",
        enterprise_id: 10,
        enterprise_name: "Open Innovation Lab",
      });
      return route.fulfill({ json: { location: "Second floor" } });
    }
    expect(route.request().method()).toBe("DELETE");
    deleteRequests += 1;
    await route.fulfill({ json: { ok: true } });
  });
  await page.goto("/queue?tab=configuration");
  const opener = page.getByRole("button", { name: "North room", exact: true });
  const actions = page.getByRole("button", { name: "Actions for North room" });
  await opener.press("Enter");
  const panel = page.getByRole("dialog", { name: "North room" });
  await expect(panel.getByRole("textbox", { name: "Name — English" })).toHaveValue("North room");
  await expect(panel.getByText("Paused", { exact: true })).toBeVisible();
  const location = panel.getByRole("textbox", { name: "Location — English" });
  await location.fill("Second floor");
  await panel.getByRole("combobox", { name: "Company", exact: true }).click();
  await page.getByRole("option", { name: "Open Innovation Lab", exact: true }).click();
  await panel.getByRole("button", { name: "Save room", exact: true }).click();
  await expect(
    page.getByText("Second floor", { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await expect(opener).toBeFocused();

  await actions.click();
  await page.getByRole("menuitem", { name: "Delete room" }).click();
  const confirmation = page.getByRole("alertdialog", { name: "Delete “North room”?" });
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

test("one room is paused or resumed from its row and from the overview (H35)", async ({ page }) => {
  const sent: string[] = [];
  const row = (id: number, name: string, status: string) => ({ id, name, status, location: null });
  const rooms = [row(7, "North room", "paused"), row(8, "South room", "active")];
  await page.route("**/api/queue/rooms", (route) => route.fulfill({ json: rooms }));
  await page.route("**/api/queue/rooms/views", (route) =>
    route.fulfill({
      json: rooms.map((room) => ({
        room,
        state: { is_paused: room.status === "paused" },
        challenge: null,
        active: null,
        called: [],
        next: [],
        has_called: false,
      })),
    }),
  );
  await page.route(/\/api\/queue\/rooms\/\d+\/(pause|resume)$/, (route) => {
    const [id, action] = new URL(route.request().url()).pathname.split("/").slice(-2);
    sent.push(`${action} ${id}`);
    const room = rooms.find((candidate) => candidate.id === Number(id));
    if (room) room.status = action === "pause" ? "paused" : "active";
    return route.fulfill({ json: {} });
  });
  const phone = test.info().project.name === "mobile-chromium";
  const inRow = async (name: string, action: string) => {
    if (phone) {
      await page.getByRole("button", { name: `Actions for ${name}` }).click();
      return page.getByRole("menuitem", { name: action, exact: true });
    }
    return page.getByRole("row").filter({ hasText: name }).getByRole("button", { name: action });
  };

  await page.goto("/queue?tab=configuration");
  await (await inRow("North room", "Resume room")).click();
  await expect.poll(() => sent).toEqual(["resume 7"]);
  await (await inRow("North room", "Pause room")).click();
  const question = page.getByRole("alertdialog", { name: "Pause “North room”?" });
  await question.getByRole("button", { name: "Pause room", exact: true }).click();
  await expect.poll(() => sent).toEqual(["resume 7", "pause 7"]);
  await expect(question).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("configuration.png") });

  await page.goto("/queue");
  const south = page.getByRole("region", { name: "South room", exact: true });
  await south.getByRole("button", { name: "Pause room", exact: true }).click();
  await page
    .getByRole("alertdialog", { name: "Pause “South room”?" })
    .getByRole("button", { name: "Pause room", exact: true })
    .click();
  await expect(south.getByRole("button", { name: "Resume room", exact: true })).toBeVisible();
  expect(sent.at(-1)).toBe("pause 8");
});

test("a save that fails keeps the panel open with what was chosen (H29, H46)", async ({ page }) => {
  await page.route("**/api/queue/rooms/8", (route) =>
    route.fulfill({ status: 500, json: { error: "internal", message: "x" } }),
  );
  await page.goto("/queue?tab=configuration");
  await page.getByRole("button", { name: "South workshop room", exact: true }).press("Enter");
  const panel = page.getByRole("dialog", { name: "South workshop room" });
  const company = panel.getByRole("combobox", { name: "Company", exact: true });
  await expect(company).toHaveText("Open Innovation Lab");
  await company.click();
  await page.getByRole("option", { name: "No company", exact: true }).click();
  await panel.getByRole("button", { name: "Save room", exact: true }).click();
  await expect(panel.getByRole("alert")).toBeVisible();
  await expect(company).toHaveText("No company");
});

test("the room panel and its table line up (H29, H72)", async ({ page }) => {
  await page.goto("/queue?tab=configuration");
  const opener = page.getByRole("button", { name: "North room", exact: true });
  const nav = await page.getByRole("navigation", { name: "Queue operations" }).boundingBox();
  if (test.info().project.name !== "mobile-chromium") {
    const table = await page.getByRole("table").boundingBox();
    expect(Math.abs(table!.x + table!.width - nav!.x - nav!.width)).toBeLessThan(2);
  }
  await opener.press("Enter");
  const panel = page.getByRole("dialog", { name: "North room" });
  const ends = await Promise.all(
    ["Name", "Location"].map(async (label) => {
      const field = panel.getByRole("textbox", { name: `${label} — English` });
      // One frame for both: the panel is still sliding in.
      return field.evaluate((element) => {
        let group = element.parentElement;
        while (group && !group.querySelector("[aria-haspopup=menu]")) group = group.parentElement;
        const code = group!.querySelector("[aria-haspopup=menu] > span:last-child")!;
        return Math.abs(element.getBoundingClientRect().right - code.getBoundingClientRect().right);
      });
    }),
  );
  for (const gap of ends) expect(gap).toBeLessThan(2);
});

test("Judging shows an empty state when the room lookup returns no rooms (H29)", async ({
  page,
}) => {
  await page.route("**/api/queue/rooms", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/challenges", (route) => route.fulfill({ json: { challenges: [] } }));
  await page.goto("/judging");
  await expect(page.getByText("No judging rooms available", { exact: true })).toBeVisible();
});
