import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/** H41, H42: nobody can scroll a wall, so blocks may neither overlap nor leave the screen. */

const HOUR = 3_600_000;
const at = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();
const MODES = ["live", "rooms", "schedule", "sponsors", "wifi", "github", "connections"] as const;

async function openWall(
  page: Page,
  mode: (typeof MODES)[number],
  announcement = false,
  data: Record<string, unknown> = {},
) {
  const responses: Record<string, unknown> = {
    "/api/tv/mode": {
      mode,
      // The longest label an operator may type.
      payload:
        mode === "live"
          ? { timer: { show: true, target: "auto", label: "Entrega ".repeat(15).trim() } }
          : null,
      source: "manual",
      broadcastAt: null,
    },
    "/api/public/event": {
      name: "HackUDC",
      timezone: "Europe/Madrid",
      hackingStartsAt: at(-10),
      hackingEndsAt: at(20),
      judgingStartsAt: null,
      judgingEndsAt: null,
      showStartCountdown: false,
    },
    "/api/tv/config": { language: "es", wifi: { ssid: "Venue-Guests", password: "secret-2027" } },
    "/api/tv/rooms": [],
    "/api/tv/github": { challenges: [], projects: [], people: [] },
    "/api/tv/connections": {
      nodes: [],
      edges: [],
      truncated: false,
      totals: { people: 0, companies: 0, connections: 0 },
    },
    "/api/tv/pulse": {
      window: { from: null, to: null },
      totals: { commits: 0, pullRequests: 0, merged: 0, activeTeams: 0 },
      buckets: [],
      current: null,
    },
    "/api/public/activities": {
      items: Array.from({ length: 12 }, (_, index) => ({
        id: index + 1,
        title: `Activity ${index + 1}`,
        description: null,
        location: "Hall",
        type: null,
        startsAt: at(index),
        endsAt: at(index + 1),
        publishAt: null,
      })),
    },
    "/api/announcements/public": {
      items: announcement
        ? [
            {
              id: 1,
              title: "Dinner is served",
              body: "Main hall",
              publishAt: null,
              expiresAt: null,
              screenPlacement: "embedded",
            },
          ]
        : [],
    },
  };
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    // Left open: a persistent stream with no events.
    if (path.endsWith("/stream")) return;
    if (path === "/api/me")
      return route.fulfill({ status: 401, json: { error: { code: "unauthenticated" } } });
    return route.fulfill({ json: data[path] ?? responses[path] ?? { items: [] } });
  });
  await page.goto("/tv");
  await expect(page.locator("header time").first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

const SCREENS = [
  [1080, 1920],
  [720, 1280],
  [768, 1024],
  [600, 1920],
  [1024, 768],
  [1280, 1024],
  [1280, 800],
  [1366, 768],
  [1600, 1080],
  [1920, 1080],
  [3840, 2160],
] as const;

for (const mode of MODES)
  test(`the top bar keeps its logo and blocks apart on every screen, ${mode}`, async ({ page }) => {
    await openWall(page, mode);
    await expect(page.locator("header h1")).toHaveCount(0);
    for (const [width, height] of SCREENS) {
      await page.setViewportSize({ width, height });
      await expect
        .poll(() =>
          page.evaluate(() => Math.round(document.querySelector("header")?.offsetWidth ?? 0)),
        )
        .toBe(width);
      const problems = () =>
        page.locator("header").evaluate((header) => {
          const boxes = [
            ...[...header.children].slice(1),
            ...(header.firstElementChild?.querySelectorAll('[role="img"], svg') ?? []),
          ].map((element) => element.getBoundingClientRect());
          const found: string[] = [];
          const bar = header.querySelector('[role="progressbar"]')?.getBoundingClientRect();
          if (!bar || bar.bottom > header.getBoundingClientRect().bottom + 1)
            found.push("the progress bar is cut");
          boxes.forEach((a, i) => {
            if (a.left < -1 || a.right > innerWidth + 1) found.push(`block ${i} leaves the screen`);
            boxes.slice(i + 1).forEach((b, j) => {
              const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
              const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
              if (x > 1 && y > 1) found.push(`blocks ${i} and ${i + j + 1} overlap`);
            });
          });
          return found;
        });
      await expect.poll(problems, { message: `${width}x${height}` }).toEqual([]);
    }
  });

test("a countdown of weeks reads in days beside its whole label", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openWall(page, "schedule", false, {
    "/api/public/event": {
      name: "HackUDC",
      timezone: "Europe/Madrid",
      hackingStartsAt: at(61 * 24 + 8.5),
      hackingEndsAt: at(63 * 24),
      judgingStartsAt: null,
      judgingEndsAt: null,
      showStartCountdown: true,
    },
  });
  await expect(page.locator("header time[data-days] .sr-only")).toHaveText(/^61d 08:\d\d:\d\d$/);
  await expect(page.locator("header [data-tv-marquee]")).toHaveAttribute("data-tv-marquee", "fit");
});

test("the programme keeps times clear of titles and shows whole rows", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  for (const mode of ["schedule", "live", "github"] as const) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await openWall(page, mode, true);
    await expect(page.locator("ol li time").first()).toBeVisible();
    const problems = () =>
      page.locator("ol:has(time)").evaluate((list) => {
        const clip = (list.parentElement as HTMLElement).getBoundingClientRect();
        const outer = (list.parentElement?.parentElement as HTMLElement).getBoundingClientRect();
        const found: string[] = [];
        if (clip.bottom > outer.bottom + 1) found.push("rows overflow the block");
        for (const row of list.querySelectorAll("li")) {
          const box = row.getBoundingClientRect();
          if (box.top < clip.bottom - 1 && box.bottom > clip.bottom + 1) found.push("a row is cut");
          const time = row.querySelector("time > span")?.getBoundingClientRect();
          const title = row.querySelector("time + div")?.getBoundingClientRect();
          if (time && title && time.right > title.left) found.push("a time covers its title");
        }
        return found;
      });
    await expect.poll(problems, { message: mode }).toEqual([]);
  }
});

test("a notice reads from across the room in every mode", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  for (const mode of MODES) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await openWall(page, mode, true);
    const notice = page.locator("header + [role=status]");
    await expect(notice, mode).toBeVisible();
    const { title, body, share } = await notice.evaluate((element) => {
      const sizeOf = (selector: string) =>
        Number.parseFloat(getComputedStyle(element.querySelector(selector) as Element).fontSize);
      return {
        title: sizeOf("h2"),
        body: sizeOf("p"),
        share: element.getBoundingClientRect().height / innerHeight,
      };
    });
    expect(title, mode).toBeGreaterThanOrEqual(48);
    expect(body, mode).toBeGreaterThanOrEqual(30);
    expect(share, mode).toBeLessThan(0.2);
  }
});

const team = (id: number) => ({ id, repo_name: `Team ${id}`, position: id, status: "waiting" });
/** One queue shared by the first five rooms, then a queue per room. */
const roomsWall = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    room: { id: index + 1, name: `Room ${index + 1}` },
    state: { is_paused: false },
    challenge: {
      id: Math.max(0, index - 4),
      title: `Challenge ${Math.max(0, index - 4)}`,
      enterprise_name: "Acme",
      queue_group_id: Math.max(0, index - 4),
    },
    active: team(100 + index),
    called: [team(200 + index), team(300 + index)],
    next: [team(400 + index), team(500 + index), team(600 + index), team(700 + index)],
    crossRoomSkips: [],
  }));

for (const [name, width, height] of [
  ["landscape", 1920, 1080],
  ["portrait", 1080, 1920],
] as const)
  test(`who waits at each door and who is next are never cut, ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const announcement of [false, true])
      for (const count of [1, 3, 6, 9, 15]) {
        await page.unrouteAll({ behavior: "ignoreErrors" });
        await openWall(page, "rooms", announcement, { "/api/tv/rooms": roomsWall(count) });
        const problems = () =>
          page.evaluate(() => {
            const found: string[] = [];
            if (!document.querySelector("article h3")) found.push("no rooms");
            const size = (element: Element) =>
              Number.parseFloat(getComputedStyle(element).fontSize);
            for (const cell of document.querySelectorAll("article h3")) {
              const door = cell.parentElement?.nextElementSibling as HTMLElement;
              if (door.scrollHeight > door.clientHeight + 1)
                found.push(
                  `${cell.textContent} is cut by ${door.scrollHeight - door.clientHeight}px`,
                );
              const presenting = cell.nextElementSibling?.lastElementChild;
              const waiting = door.querySelector("ol");
              if (presenting && waiting && size(waiting) < size(presenting) * 2)
                found.push("who presents competes with the door");
            }
            if (
              document.querySelectorAll("article h3").length * 2 !==
              [...document.querySelectorAll("article h3")].reduce(
                (sum, cell) =>
                  sum +
                  (cell.parentElement?.nextElementSibling?.querySelectorAll("li").length ?? 0),
                0,
              )
            )
              found.push("someone at a door is not named");
            for (const article of document.querySelectorAll("article"))
              if (article.scrollHeight > article.clientHeight + 1) found.push("a queue overflows");
            return found;
          });
        await expect.poll(problems, { message: `${count} rooms, ${announcement}` }).toEqual([]);
      }
  });

for (const [name, width, height] of [
  ["landscape", 1920, 1080],
  ["portrait", 1080, 1920],
] as const)
  test(`activities running at once are all readable, ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const announcement of [false, true])
      for (const count of [1, 2, 3]) {
        const items = Array.from({ length: count + 5 }, (_, index) => ({
          id: index + 1,
          title: index % 2 ? "Merienda" : "Taller: despliegue de modelos con pocos recursos",
          description: null,
          location: "Hall",
          type: null,
          startsAt: at(index < count ? -0.5 : index),
          endsAt: at(index + 1),
          publishAt: null,
        }));
        await page.unrouteAll({ behavior: "ignoreErrors" });
        await openWall(page, "schedule", announcement, { "/api/public/activities": { items } });
        const problems = () =>
          page.evaluate((expected) => {
            const titles = [...document.querySelectorAll("li h2")];
            const found = titles.length === expected ? [] : [`${titles.length} activities`];
            for (const title of titles) {
              const block = title.closest("li") as HTMLElement;
              if (block.scrollHeight > block.clientHeight + 1)
                found.push(`an activity is cut by ${block.scrollHeight - block.clientHeight}px`);
              // Descenders overflow the last line box by a few pixels.
              if (title.scrollHeight > title.clientHeight * 1.2) found.push("a title is cut");
            }
            return found;
          }, count);
        await expect.poll(problems, { message: `${count}, ${announcement}` }).toEqual([]);
      }
  });
