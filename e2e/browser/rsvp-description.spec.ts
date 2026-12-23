import { expect, shellUser, test } from "./fixtures";

const DESCRIPTION = `# Time to refuel!

More details about the food will be available closer to the event.

## Meal distribution

- Have your **accreditation ready** to be scanned.
- Everyone joins the same queue.
- Each participant is entitled to one serving at first.

## Want seconds?

We'll announce them in the app. *Whoever has not eaten yet goes first.*

[See the schedule](https://example.com)`;

test("unanswered RSVPs show on Home and their descriptions open on demand (H48, H59)", async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => localStorage.setItem("hackos.cookie-notice.dismissed", "true"));
  const item = (activityId: number, name: string, description: string | null, answer = "yes") => ({
    activityId,
    name,
    description,
    date: "2030-02-26T20:00:00.000Z",
    closesAt: "2030-02-25T20:00:00.000Z",
    location: "Planta 1",
    answer: answer || null,
    locked: false,
    isMeal: true,
  });
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile" || path === "/api/realtime/stream")
      return route.fallback();
    await route.fulfill({
      json:
        path === "/api/me"
          ? { ...shellUser, hasEventAccess: true }
          : path === "/api/me/rsvps"
            ? {
                items: [
                  item(1, "Friday dinner", DESCRIPTION, ""),
                  item(2, "Breakfast", null, ""),
                  item(3, "Saturday lunch", "Bring your **badge**."),
                ],
              }
            : {
                items: [],
                total: 0,
                responses: [],
                applications: [],
                projects: [],
                sponsors: [],
                collaborators: [],
              },
    });
  });
  await page.goto("/event");
  await expect(page.getByText("Say if you're coming to 2 activities")).toBeVisible();
  await page.screenshot({ path: `.screenshots/rsvp-home-${info.project.name}.png` });
  await page.getByRole("link", { name: "My attendance", exact: true }).click();

  const dinner = page.locator('[data-activity="1"]');
  const toggle = dinner.getByRole("button", { name: /Read description/ });
  await expect(toggle).toBeVisible();
  await expect(dinner).not.toContainText("Time to refuel!");
  await expect(page.locator('[data-activity="2"]').getByRole("button")).toHaveCount(0);
  await page.screenshot({ path: `.screenshots/rsvp-collapsed-${info.project.name}.png` });

  await toggle.click();
  await expect(dinner.getByRole("heading", { name: "Time to refuel!" })).toBeVisible();
  await expect(dinner).not.toContainText("**");
  await page.screenshot({ path: `.screenshots/rsvp-expanded-${info.project.name}.png` });

  await toggle.click();
  await expect(dinner).not.toContainText("Time to refuel!");
  await expect(toggle).toBeInViewport();
});
