import type { Page } from "@playwright/test";
import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";
import { expectColumnsLevel, expectHeaderLevel, expectPanelLevel } from "./record-alignment";

// docs/ui-standard.md §1: no record's picture is shorter than its text.
const text = (en: string) => ({ en, es: en, gl: en });
const LONG_NAME =
  "Tidepool Sensors for every shellfish gatherer between Fisterra and the mouth of the Miño, with tides, weather and closures";
const company = { id: 7, name: "Acme Labs", logoUrl: null, logoNegativeUrl: null, website: null };
const project = {
  id: 10,
  name: "Tidepool Sensors",
  description: "Tide tables for shellfish gatherers.",
  githubUrl: null,
  demoUrl: null,
  submissionStatus: "submitted",
  submittedAt: "2027-02-01T10:00:00.000Z",
  canEdit: false,
  canSubmit: false,
  canInvite: false,
  presentationTimingPreference: "no_preference",
  revision: 0,
  formVersion: 1,
  template: [],
  sections: [],
  responses: {},
  files: [],
  members: [{ userId: 1, name: "Xoana", status: "active", photoUrl: null }],
  challenges: [],
};

async function open(page: Page, url: string, name = project.name) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    localStorage.setItem("hackos-language", "en");
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  });
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile" || path === "/api/realtime/stream")
      return route.fallback();
    if (path === "/api/me")
      return route.fulfill({
        json: { ...shellUser, hasProject: true, capabilities: [CAPABILITIES.USERS_READ] },
      });
    if (path === "/api/me/projects/10") return route.fulfill({ json: { ...project, name } });
    if (path === "/api/users/20")
      return route.fulfill({
        json: { ...shellUser, id: 20, foodIntolerances: [], image: null, badgeId: null },
      });
    if (path === "/api/users/20/activity")
      return route.fulfill({ json: { signals: [], passes: [] } });
    if (path === "/api/enterprises/7/profile")
      return route.fulfill({
        json: {
          ...company,
          website: "https://acme.example",
          description: null,
          representatives: [],
          challenges: [],
          activities: [],
        },
      });
    if (path === "/api/public/challenges")
      return route.fulfill({
        json: {
          items: [
            {
              id: 1,
              title: text("Best hack"),
              description: text("Build something for the coast."),
              criteria: text(""),
              prizes: [{ name: "A trip to the Cíes islands" }],
              availableFrom: null,
              enterprise: company,
            },
          ],
        },
      });
    return route.fulfill({
      json: { items: [], total: 0, intolerances: [], sizes: [], challenges: [], judges: [] },
    });
  });
  await page.goto(url);
  await expect(page.locator('main [data-slot="page-header"]').first()).toBeVisible();
}

for (const [width, height] of [
  [1440, 900],
  [390, 844],
] as const) {
  test.describe(`${width}px`, () => {
    test.use({ viewport: { width, height } });

    for (const [name, url] of [
      ["a company with its website", "/companies/7"],
      ["a person", "/users/20"],
      ["a challenge with its company", "/challenge/1"],
      ["a project without a second line", "/my-project/10"],
      ["the design system's record", "/design-system?view=page-header"],
    ] as const)
      test(`the picture of ${name} is level with its text (H55)`, async ({ page }) => {
        await open(page, url);
        if (url.startsWith("/design-system")) {
          // Its page has a header of its own, without a picture.
          await page
            .locator('main [data-slot="page-header"]:has([data-slot="avatar"])')
            .first()
            .evaluate((record) => document.querySelector("main")?.prepend(record));
        }
        await expectHeaderLevel(page, name);
      });

    test("a title that wraps stays centred on the picture (H55)", async ({ page }) => {
      await open(page, "/my-project/10", LONG_NAME.repeat(2));
      await expectHeaderLevel(page, "long title");
    });
  });
}

test("a project's columns start at the same height (H18, H55)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "/my-project/10");
  await expectColumnsLevel(page, "project");
});

test("a challenge's prizes are level with its description (H45, H55)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "/challenge/1");
  await expectPanelLevel(page, "challenge");
});
