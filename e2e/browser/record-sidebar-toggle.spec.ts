import { devices } from "@playwright/test";
import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";

// H48
const { defaultBrowserType: _browser, ...pixel } = devices["Pixel 7"];
test.use(pixel);
// Coarse-pointer emulation needs a Chromium device profile.
test.skip(({ browserName }) => browserName !== "chromium");

const label = (en: string) => ({ en, es: en, gl: en });
const project = {
  id: 10,
  name: "Tidepool Sensors",
  description: null,
  githubUrl: null,
  demoUrl: null,
  submissionStatus: "draft",
  canEdit: true,
  canSubmit: false,
  canInvite: false,
  presentationTimingPreference: "no_preference",
  revision: 0,
  formVersion: 1,
  template: [
    {
      key: "about",
      label: label("About"),
      kind: "textarea",
      required: false,
      project_description: true,
    },
  ],
  sections: [],
  responses: {},
  files: [],
  members: [{ userId: 1, name: "Alex Example", status: "active", photoUrl: null }],
  challenges: [],
};

test("record title row clears the floating sidebar button", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("hackos-language", "en");
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  });
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    if (path === "/api/me")
      return route.fulfill({
        json: { ...shellUser, hasProject: true, capabilities: [CAPABILITIES.PROJECTS_EDIT] },
      });
    if (path === "/api/me/projects/10") return route.fulfill({ json: project });
    return route.fulfill({ json: { items: [], total: 0, intolerances: [], sizes: [] } });
  });
  await page.goto("/my-project/10");
  const title = page.getByRole("heading", { name: "Tidepool Sensors", exact: true });
  await expect(title).toBeVisible();
  const toggle = page.locator('[data-sidebar="trigger"]:visible').first();
  await expect(toggle).toBeVisible();
  const button = await toggle.boundingBox();
  const back = await page.locator("[data-back-link]").boundingBox();
  const heading = await title.boundingBox();
  if (!button || !back || !heading) throw new Error("missing geometry");
  const overlaps = (a: typeof button, b: typeof button) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  expect(overlaps(button, back)).toBe(false);
  expect(overlaps(button, heading)).toBe(false);
  // Beside an avatar or logo the way back has its own row.
  expect(heading.y).toBeGreaterThanOrEqual(back.y + back.height);
});

const person = {
  userId: 42,
  displayName: "Ana Perez",
  photoUrl: null,
  headline: null,
  bio: null,
  socials: [],
  projects: [],
  challenges: [],
  enterprises: [],
};

for (const [name, url] of [
  ["a person profile", "/people/42"],
  ["a company still loading", "/companies/7"],
]) {
  test(`the way back on ${name} clears the floating sidebar button`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("hackos.cookie-notice.dismissed", "true"));
    await page.route("**/api/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/me/public-profile") return route.fallback();
      if (path === "/api/me") return route.fulfill({ json: shellUser });
      if (path === "/api/directory/42") return route.fulfill({ json: person });
      if (path === "/api/enterprises/7/profile") return new Promise<void>(() => {});
      return route.fulfill({ json: { items: [], total: 0 } });
    });
    await page.goto(url);
    const back = page.locator("[data-back-link]");
    await expect(back).toBeVisible();
    // A trial click fails while another control sits on top of the link.
    await back.click({ trial: true, timeout: 5_000 });
  });
}
