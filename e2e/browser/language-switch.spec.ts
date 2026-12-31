import type { BrowserContext, Page } from "@playwright/test";
import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { newContext } from "./clock";
import { expect, shellUser, test } from "./fixtures";

const activity = {
  description: null,
  type: "workshop",
  requiresScan: false,
  visibility: "shown",
  publishAt: null,
  audiences: [],
  owners: [],
  primaryLanguage: "es",
  descriptionI18n: {},
};
const items = [
  {
    ...activity,
    id: 1,
    title: "Taller de cerámica",
    titleI18n: { en: "Pottery workshop" },
    location: "Sala azul",
    locationI18n: { es: "Sala azul", en: "Blue room" },
    startsAt: "2026-12-28T10:00:00.000Z",
    endsAt: "2026-12-28T11:00:00.000Z",
  },
  {
    ...activity,
    id: 2,
    title: "Paseo sin traducir",
    titleI18n: {},
    location: null,
    startsAt: "2026-12-29T09:00:00.000Z",
    endsAt: "2026-12-29T10:00:00.000Z",
  },
];

/** One account for every browser that signs in to it, so a choice has to reach it to last. */
async function serve(context: BrowserContext, account: { language: string }) {
  await context.addInitScript(() => {
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  });
  await context.route("**/api/**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/api/me/public-profile")
      return route.fulfill({
        json: { onboardingCompletedAt: "2026-10-01T00:00:00.000Z", consentedAt: null },
      });
    if (path === "/api/realtime/stream")
      return route.fulfill({ contentType: "text/event-stream", body: ": ready\n\n" });
    if (path === "/api/me") {
      if (request.method() === "PATCH") Object.assign(account, request.postDataJSON());
      return route.fulfill({
        json: { ...shellUser, capabilities: Object.values(CAPABILITIES), ...account },
      });
    }
    if (path === "/api/me/ui-prefs") return route.fulfill({ json: {} });
    if (path === "/api/schedule" || path === "/api/public/activities")
      return route.fulfill({ json: { items } });
    return route.fulfill({ json: { items: [], total: 0 } });
  });
}

/** The schedule draws a list and a timeline and shows one of them. */
const seen = (page: Page, text: string) => page.getByText(text).filter({ visible: true }).first();

async function chooseEnglish(page: Page) {
  const account = page.getByRole("button", { name: /Shell/ });
  const phone = (page.viewportSize()?.width ?? 0) < 768;
  if (phone) await page.getByRole("button", { name: "Alternar barra lateral" }).first().click();
  await account.click();
  await page.getByRole("menuitem", { name: /Idioma/ }).click();
  await page.getByRole("menuitemradio", { name: "English" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  if (phone) {
    // While the menu closes, Escape is still its own and the sidebar stays open.
    await expect(page.getByRole("menu")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(account).toHaveCount(0);
  } else await expect(page.getByRole("link", { name: "Schedule" }).first()).toBeVisible();
}

async function expectSpanish(page: Page) {
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await expect(page.getByRole("heading", { level: 1, name: "Programa" })).toBeVisible();
  await expect(seen(page, "Taller de cerámica")).toBeVisible();
}

async function expectEnglish(page: Page) {
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { level: 1, name: "Schedule" })).toBeVisible();
  await expect(seen(page, "Pottery workshop")).toBeVisible();
  await expect(seen(page, "Blue room")).toBeVisible();
  // Nobody translated this one, so its original stays.
  await expect(seen(page, "Paseo sin traducir")).toBeVisible();
  await expect(page.getByText("Taller de cerámica")).toHaveCount(0);
}

// H48, H50
test("a language picked in the sidebar reaches the schedule and stays with the account", async ({
  browser,
  context,
  page,
}) => {
  const account = { language: "es" };
  await serve(context, account);
  await page.goto("/schedule");
  await expectSpanish(page);

  await chooseEnglish(page);
  await expectEnglish(page);
  await expect.poll(() => account.language).toBe("en");

  await page.reload();
  await expectEnglish(page);

  const elsewhere = await newContext(browser, { locale: "es-ES" });
  await serve(elsewhere, account);
  const other = await elsewhere.newPage();
  await other.goto("/schedule");
  await expectEnglish(other);
  await elsewhere.close();
});

// H48, H50
test("the public schedule changes language without being read again", async ({ context, page }) => {
  await serve(context, { language: "es" });
  await page.goto("/timetable");
  await expect(seen(page, "Taller de cerámica")).toBeVisible();

  // Reads that never answer: what is on screen has to be enough.
  await context.route("**/api/public/activities", () => undefined);
  await chooseEnglish(page);

  await expect(seen(page, "Pottery workshop")).toBeVisible();
  await expect(page.getByText("Taller de cerámica")).toHaveCount(0);
});
