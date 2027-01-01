import { now } from "./clock";
import { expect, shellUser, test } from "./fixtures";

const svg = (width: number, height: number) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect x="8%" y="8%" width="84%" height="84%" fill="#4a90d9"/></svg>`,
  )}`;
const SIZES = [
  [94, 20],
  [480, 200],
  [24, 24],
  [500, 210],
  [900, 120],
];
const company = (kind: string) => (size: number[], index: number) => ({
  enterpriseId: index + (kind === "sponsor" ? 1 : 20),
  name: `${kind} ${index}`,
  kind,
  logoUrl: svg(size[0], size[1]),
  logoNegativeUrl: null,
  website: null,
});

// H44, H45, H47
for (const width of [1440, 390]) {
  test(`Home shows the countdown and large logos at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.addInitScript(() => {
      localStorage.setItem("hackos-language", "en");
      localStorage.setItem("hackos.cookie-notice.dismissed", "true");
    });
    await page.route("**/api/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/me/public-profile") return route.fallback();
      if (path === "/api/me") return route.fulfill({ json: shellUser });
      if (path === "/api/realtime/stream")
        return route.fulfill({ contentType: "text/event-stream", body: ": ready\n\n" });
      if (path === "/api/public/event")
        return route.fulfill({
          json: {
            name: "Test event",
            timezone: "Europe/Madrid",
            hackingStartsAt: new Date(now() + 66 * 86_400_000 + 1_586_000).toISOString(),
            hackingEndsAt: new Date(now() + 68 * 86_400_000).toISOString(),
            showStartCountdown: true,
            judgingStartsAt: null,
            judgingEndsAt: null,
          },
        });
      if (path === "/api/public/sponsors")
        return route.fulfill({
          json: {
            items: [...SIZES.map(company("sponsor")), ...SIZES.map(company("collaborator"))],
          },
        });
      return route.fulfill({
        json: { items: [], total: 0, applications: [], responses: [], preferences: [] },
      });
    });
    await page.goto("/event");

    const countdown = page.getByRole("region", { name: "Hacking starts in" }).locator("time");
    await expect(countdown).toHaveText(/^66\sd 00:\d\d:\d\d$/);

    const logos = page.getByRole("link", { name: /^(sponsor|collaborator) \d$/ });
    await expect(logos).toHaveCount(SIZES.length * 2);
    await page.evaluate(() =>
      Promise.all([...document.images].map((image) => image.decode().catch(() => undefined))),
    );
    const boxes = await logos.evaluateAll((links) =>
      links.map((link) => {
        const mark = [...link.querySelectorAll("img")].find((image) => image.offsetWidth > 0);
        const tile = link.getBoundingClientRect();
        const box = mark?.getBoundingClientRect();
        return {
          width: mark?.offsetWidth ?? 0,
          height: mark?.offsetHeight ?? 0,
          tileWidth: tile.width,
          tileHeight: tile.height,
          offCenter: box ? box.left + box.width / 2 - (tile.left + tile.width / 2) : Infinity,
          position: mark ? getComputedStyle(mark).objectPosition : "",
        };
      }),
    );
    // Small files scale up too, so the drawn mark always reaches its tile's padding.
    for (const box of boxes) {
      expect(box.height).toBeGreaterThanOrEqual(96);
      expect(box.width).toBeGreaterThanOrEqual(box.tileWidth - 50);
      expect(box.width).toBeLessThanOrEqual(box.tileWidth);
      expect(box.height).toBeLessThanOrEqual(box.tileHeight);
      expect(Math.abs(box.offCenter)).toBeLessThan(1);
      expect(box.position).toBe("50% 50%");
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  });
}
