import type { Page } from "@playwright/test";
import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";

// H29, H46

async function openQueue(page: Page, language: "en" | "es" | "gl") {
  const own = new Map<number, number | null>([
    [1, null],
    [2, 5],
  ]);
  const saved: unknown[] = [];
  const queue = () => ({
    id: 9,
    enterpriseId: 4,
    enterpriseName: "Faro Labs",
    enterpriseLogoUrl: null,
    enterpriseLogoNegativeUrl: null,
    displayName: "Smart harbour",
    maxInWaitingArea: 2,
    presentationSeconds: 450,
    preparationSeconds: 120,
    challenges: [
      { id: 1, title: "Smart harbour", presentationSeconds: 450, preparationSeconds: 120 },
    ],
    rooms: [...own].map(([id, maxInWaitingArea]) => ({ id, name: `Room ${id}`, maxInWaitingArea })),
    criteria: null,
    teams: 0,
    evaluatedTeams: 0,
    totalTeams: 0,
    shared: false,
    evaluationStarted: false,
  });
  await page.addInitScript((lang) => {
    localStorage.setItem("hackos-language", lang);
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  }, language);
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    if (path === "/api/me")
      return route.fulfill({
        json: { ...shellUser, language, capabilities: [CAPABILITIES.QUEUE_ADMIN] },
      });
    if (path === "/api/realtime/stream")
      return route.fulfill({ contentType: "text/event-stream", body: ": ready\n\n" });
    if (path === "/api/queue/groups/9/queue")
      return route.fulfill({
        json: {
          group: {
            id: 9,
            display_name: "Smart harbour",
            enterprise_id: 4,
            enterprise_name: "Faro Labs",
          },
          challenges: [{ id: 1, title: "Smart harbour" }],
          entries: [],
          firstWaitingPosition: 1,
        },
      });
    if (path === "/api/queue/groups") return route.fulfill({ json: { groups: [queue()] } });
    if (path === "/api/enterprises/4/assignable-rooms")
      return route.fulfill({ json: { rooms: queue().rooms } });
    const room = /^\/api\/queue\/rooms\/(\d+)\/state$/.exec(path);
    if (room) {
      const body = route.request().postDataJSON();
      saved.push([Number(room[1]), body]);
      own.set(Number(room[1]), body.maxInWaitingArea);
      return route.fulfill({ json: {} });
    }
    return route.fulfill({ json: {} });
  });
  await page.goto("/queue/queues/9");
  await expect(page.getByRole("button", { name: /^Room 2:/ })).toHaveText("5");
  return saved;
}

test("a room gets its own waiting capacity and goes back to the queue's", async ({ page }) => {
  const saved = await openQueue(page, "en");
  const room = (id: number) => page.getByRole("button", { name: new RegExp(`^Room ${id}:`) });
  await expect(room(1)).toHaveText("2, as in the queue");

  await room(1).click();
  await page.getByLabel("Room 1", { exact: true }).fill("0");
  await page.keyboard.press("Enter");
  await expect(room(1)).toHaveText("0");

  await room(2).click();
  await page.getByLabel("Room 2", { exact: true }).fill("");
  await page.keyboard.press("Enter");
  await expect(room(2)).toHaveText("2, as in the queue");
  expect(saved).toEqual([
    [1, { maxInWaitingArea: 0 }],
    [2, { maxInWaitingArea: null }],
  ]);
});

for (const language of ["en", "es", "gl"] as const) {
  test(`the queue page's columns, times and capacity rows stay level, ${language}`, async ({
    page,
  }) => {
    await openQueue(page, language);
    await page.evaluate(() => document.fonts.ready);
    const headings = page.locator("main h2");
    const lists = page.locator("main section dl");
    await expect(lists).toHaveCount(3);
    const editors = lists.locator("dd");
    for (const width of [1024, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      const top = async (index: number) => (await headings.nth(index).boundingBox())!.y;
      expect(Math.abs((await top(0)) - (await top(1))), `${width} px`).toBeLessThanOrEqual(1);

      const middles = () =>
        lists.evaluateAll((all) =>
          all.flatMap((list) =>
            [...list.querySelectorAll("dt")].map((name) => {
              const line = (element: Element) => {
                const text = document.createRange();
                text.selectNodeContents(element);
                const box = text.getClientRects()[0];
                return box.top + box.height / 2;
              };
              return Math.abs(
                line(name) - line(name.nextElementSibling!.querySelector("button span")!),
              );
            }),
          ),
        );
      for (const distance of await middles()) expect(distance).toBeLessThanOrEqual(2);
      const lefts = await editors.evaluateAll((cells) =>
        cells.map((cell) => Math.round(cell.getBoundingClientRect().left)),
      );
      expect(new Set(lefts).size).toBe(1);
    }
  });
}
