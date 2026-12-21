import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";

// H22/H24: the narrow directory must expose each person's operational state before drill-down.
test("logistics directory keeps each state visible on narrow screens", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  });
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    if (path.includes("stream")) {
      return route.fulfill({ contentType: "text/event-stream", body: ": ready\n\n" });
    }
    if (path === "/api/me") {
      return route.fulfill({
        json: {
          ...shellUser,
          capabilities: [CAPABILITIES.ACCREDIT_SCAN, CAPABILITIES.PRESENCE_SCAN],
        },
      });
    }
    if (path === "/api/logistics/people") {
      return route.fulfill({
        json: {
          items: [
            {
              userId: 22,
              name: "Alex",
              surname: "Rivera",
              email: "alex@example.test",
              badgeId: "B-1024",
              confirmed: false,
              eventAccess: false,
              present: true,
            },
            {
              userId: 23,
              name: "Sam",
              surname: "Okafor",
              email: "sam@example.test",
              badgeId: "B-1025",
              confirmed: true,
              eventAccess: true,
              present: true,
            },
          ],
        },
      });
    }
    if (path === "/api/presence/hours") return route.fulfill({ json: [] });
    if (path === "/api/users/22/card") {
      return route.fulfill({
        json: {
          id: 22,
          name: "Alex",
          surname: "Rivera",
          image: null,
          badgeId: "B-1024",
          visibleRoleName: null,
          confirmedSpot: false,
        },
      });
    }
    if (path === "/api/presence/timeline/22") {
      return route.fulfill({
        json: {
          person: { name: "Alex", surname: "Rivera" },
          certaintyWindowMinutes: 120,
          activities: [],
          signals: [],
          conflicts: [],
          windows: [],
        },
      });
    }
    if (path === "/api/accreditation/lookup-user") {
      return route.fulfill({
        json: {
          userId: 22,
          name: "Alex",
          surname: "Rivera",
          email: "alex@example.test",
          confirmed: false,
          hasEventAccess: false,
          alreadyAccredited: true,
          currentBadge: "B-1024",
          intolerances: [],
        },
      });
    }
    return route.fulfill({ json: { items: [], unreadCount: 0 } });
  });
  await page.goto("/users?view=accreditation");
  const person = page.getByRole("link", { name: /Alex Rivera/ });
  await expect(person).toBeVisible();
  // One state per row: missing event access outranks being inside.
  for (const [name, label] of [
    [/Alex Rivera/, "No event access"],
    [/Sam Okafor/, "Inside"],
  ] as const) {
    const state = page.getByRole("link", { name }).getByText(label, { exact: true });
    await expect(state).toBeVisible();
    const bounds = await state.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds?.x).toBeGreaterThanOrEqual(0);
    expect((bounds?.x ?? 0) + (bounds?.width ?? 0)).toBeLessThanOrEqual(390);
  }
  await person.click();
  await expect(page).toHaveURL(/\/users\/22\?tab=attendance$/);
  await expect(page.getByRole("heading", { name: "Alex Rivera", exact: true })).toBeVisible();
});
