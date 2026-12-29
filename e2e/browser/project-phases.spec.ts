import { mkdir } from "node:fs/promises";
import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";

test("project phases share the event category save and event timezone", async ({ page }, info) => {
  await page.addInitScript(() => localStorage.setItem("hackos.cookie-notice.dismissed", "true"));
  let saved: Record<string, unknown> | null = null;
  const config = {
    name: "HackUDC",
    tagline: "",
    timezone: "Europe/Madrid",
    eventStartsAt: null,
    eventEndsAt: null,
    hackingStartsAt: null,
    hackingEndsAt: null,
    showStartCountdown: false,
    eventReminder: null,
    projectDraftsOpenAt: null,
    projectSubmissionsCloseAt: null,
    helpersStartAt: null,
    helpersEndAt: null,
    projectDraftVisibility: "team_only",
    projectGalleryOpensAt: null,
    projectGalleryAudience: "staff",
    projectMaxTeamSize: null,
  };
  const dates = {
    name: config.name,
    timezone: config.timezone,
    showStartCountdown: false,
    eventReminder: null,
    eventStartsAt: null,
    eventEndsAt: null,
    presenceAutoEntryAt: null,
    hackingStartsAt: null,
    hackingEndsAt: null,
    projectDraftsOpenAt: null,
    projectSubmissionsCloseAt: null,
    helpersStartAt: null,
    helpersEndAt: null,
    projectGalleryOpensAt: null,
    judgingStartsAt: null,
    judgingEndsAt: null,
    applications: [],
  };
  await page.addInitScript(() => localStorage.setItem("hackos-language", "en"));
  await page.route("**/api/**", (route) => {
    if (new URL(route.request().url()).pathname === "/api/me/public-profile") {
      return route.fallback();
    }
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me")
      return route.fulfill({ json: { ...shellUser, capabilities: [CAPABILITIES.EVENT_MANAGE] } });
    if (path === "/api/event") return route.fulfill({ json: config });
    if (path === "/api/event/dates") {
      if (route.request().method() === "PATCH") saved = route.request().postDataJSON();
      return route.fulfill({ json: { ...dates, ...saved } });
    }
    return route.fulfill({ json: { items: [], total: 0 } });
  });
  await page.goto("/settings/event?tab=dates");
  const notice = page.locator('aside[aria-labelledby="cookie-notice-title"]');
  if (await notice.isVisible()) await notice.locator("button").first().click();
  for (const [name, day, time] of [
    ["Project creation opens", "2027-03-05", "12:00"],
    ["Project submissions close", "2027-03-07", "12:00"],
    ["Gallery opens", "2027-03-07", "13:00"],
  ]) {
    await page.getByRole("button", { name }).click();
    await page.getByText("Choose date and time", { exact: true }).click();
    await page.locator("input[data-part=date]").fill(day);
    await page.locator("input[data-part=time]").fill(time);
  }
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect.poll(() => saved?.projectDraftsOpenAt).toBe("2027-03-05T11:00:00.000Z");
  expect(saved).not.toHaveProperty("name");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await mkdir("/tmp/hackos-1011-screenshots", { recursive: true });
  await page.screenshot({
    path: `/tmp/hackos-1011-screenshots/phases-${info.project.name}.png`,
    fullPage: true,
  });
});
