import AxeBuilder from "@axe-core/playwright";
import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";

const enterprise = (id: number, name: string) => ({
  id,
  name,
  website: `https://${name.toLowerCase().replaceAll(" ", "")}.example.com`,
  logo_url: null,
  logo_negative_url: null,
  description: "Autonomous systems for a more resilient, sustainable world.",
  description_i18n: null,
  priority: 1,
  kind: "sponsor",
  position: id,
  visibility: "visible",
  available_from: null,
  director_id: null,
  stand_scannable: false,
  representative_limit: null,
  created_at: "2026-01-01T00:00:00.000Z",
});

test("opening a company keeps it below the portal tabs", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    localStorage.setItem("hackos-language", "en");
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  });
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    if (path === "/api/me")
      return route.fulfill({
        json: { ...shellUser, capabilities: [CAPABILITIES.SPONSORS_MANAGE] },
      });
    if (path === "/api/realtime/stream")
      return route.fulfill({ contentType: "text/event-stream", body: ": ready\n\n" });
    if (path === "/api/enterprises")
      return route.fulfill({
        json: {
          enterprises: [enterprise(7, "Acme Example Labs"), enterprise(8, "Globex")],
        },
      });
    if (path === "/api/enterprises/7")
      return route.fulfill({ json: enterprise(7, "Acme Example Labs") });
    if (path === "/api/enterprises/7/slots")
      return route.fulfill({
        json: { representatives: [], claimsLeft: 0, references: [], slots: [] },
      });
    if (path === "/api/enterprises/7/activities")
      return route.fulfill({
        json: {
          activities: [
            {
              id: 11,
              scheduleId: null,
              title: "Building resilient systems",
              description: "A practical look at resilient infrastructure.",
              primaryLanguage: "en",
              titleI18n: {},
              descriptionI18n: {},
              type: "talk",
              speakers: [],
              guestSpeakers: [],
            },
          ],
        },
      });
    if (path === "/api/enterprises/7/judges") return route.fulfill({ json: { judges: [] } });
    if (path === "/api/enterprises/7/stand-tags") return route.fulfill({ json: { tags: [] } });
    if (path === "/api/sponsor-merch")
      return route.fulfill({
        json: { items: [], enterprises: [{ id: 7, name: "Acme Example Labs" }] },
      });
    if (path === "/api/sponsor-faq") return route.fulfill({ json: { items: [] } });
    if (path === "/api/challenges") return route.fulfill({ json: { challenges: [] } });
    if (path === "/api/me/applications") return route.fulfill({ json: { responses: [] } });
    if (path.startsWith("/api/sponsor-pages/")) return route.fulfill({ json: { dueDate: null } });
    return route.fulfill({ json: {} });
  });

  await page.goto("/sponsor-logistics?tab=company");
  const tabs = page.locator('[data-slot="underline-nav"]');
  await expect(tabs).toBeVisible();
  await page.getByRole("link", { name: /Acme Example Labs/ }).click();

  const companyHeading = page.getByRole("heading", { name: "Acme Example Labs" });
  await expect(companyHeading).toBeVisible();
  const recordHeader = companyHeading.locator("xpath=ancestor::header[@data-slot='page-header']");
  const companyData = recordHeader.locator("..");
  const website = recordHeader.getByRole("link", { name: /acmeexamplelabs\.example\.com/ });
  const visibleState = recordHeader.getByText("Visible", { exact: true });
  await expect(recordHeader.getByRole("link", { name: "Back to Companies" })).toHaveAttribute(
    "href",
    "/sponsor-logistics?tab=company",
  );
  await expect(recordHeader.getByText("Priority 1")).toHaveCount(0);
  const websitePosition = await website.boundingBox();
  const statePosition = await visibleState.boundingBox();
  if (!websitePosition || !statePosition) throw new Error("Company identity has no geometry");
  expect(websitePosition.y + websitePosition.height).toBeLessThanOrEqual(statePosition.y);
  await expect(
    companyData.getByRole("link", { name: /acmeexamplelabs\.example\.com/ }),
  ).toBeVisible();
  await expect(
    companyData.getByText("Autonomous systems for a more resilient, sustainable world."),
  ).toBeVisible();
  const talkSummary = page.getByRole("link", { name: /Building resilient systems/ });
  await expect(talkSummary).toContainText("A practical look at resilient infrastructure.");
  await expect(talkSummary).toHaveAttribute("href", "/sponsor-logistics?tab=schedule&company=7");
  const logoBox = await page.getByRole("button", { name: "Upload logo: AL" }).boundingBox();
  if (!logoBox) throw new Error("Company logo control has no geometry");
  expect(logoBox.width).toBeCloseTo(96, 0);
  await expect(tabs.getByRole("link", { name: "Companies" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  const lightAudit = await new AxeBuilder({ page }).analyze();
  expect(
    lightAudit.violations.map(({ id, nodes }) => ({
      id,
      nodes: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })),
    })),
  ).toEqual([]);
  const tabsBox = await tabs.boundingBox();
  const headingBox = await companyHeading.boundingBox();
  if (!tabsBox || !headingBox) throw new Error("Portal tabs or company heading has no geometry");
  expect(tabsBox.y + tabsBox.height).toBeLessThan(headingBox.y);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const detailsDialog = page.getByRole("dialog");
  await expect(detailsDialog.getByLabel("Visibility")).toBeVisible();
  await expect(detailsDialog.getByLabel("Category")).toBeVisible();
  await expect(detailsDialog.getByLabel("Representative limit")).toBeVisible();
  const detailsAudit = await new AxeBuilder({ page }).analyze();
  expect(detailsAudit.violations.map(({ id }) => id)).toEqual([]);
  await page.screenshot({
    path: testInfo.outputPath("company-portal-details-editor.png"),
    fullPage: true,
  });
  await page.keyboard.press("Escape");
  await expect(detailsDialog).toBeHidden();

  const memberHeading = page.getByRole("heading", { name: "Members" });
  const tagsHeading = page.getByRole("heading", { name: "Tags" });
  const memberBox = await memberHeading.boundingBox();
  const tagsBox = await tagsHeading.boundingBox();
  const companyDataBox = await companyData.locator(".max-w-3xl").boundingBox();
  if (!memberBox || !tagsBox || !companyDataBox)
    throw new Error("Company data or management sections have no geometry");
  expect(Math.abs(memberBox.x - tagsBox.x)).toBeLessThan(1);
  expect(companyDataBox.x + companyDataBox.width).toBeLessThan(memberBox.x);

  await page.evaluate(() => document.fonts.ready);
  await page.locator("nextjs-portal").evaluateAll((portals) => {
    portals.forEach((portal) => {
      portal.remove();
    });
  });
  await page.screenshot({ path: testInfo.outputPath("company-portal-detail.png"), fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(tabs).toBeVisible();
  await expect(companyHeading).toBeVisible();
  const mobileLogoBox = await page.getByRole("button", { name: "Upload logo: AL" }).boundingBox();
  if (!mobileLogoBox) throw new Error("Company logo control has no geometry at mobile width");
  expect(mobileLogoBox.width).toBeCloseTo(80, 0);
  const websiteBox = await page
    .getByRole("link", { name: /acmeexamplelabs\.example\.com/ })
    .boundingBox();
  if (!websiteBox) throw new Error("Company website link has no geometry");
  expect(websiteBox.height).toBeLessThan(60);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({
    path: testInfo.outputPath("company-portal-detail-mobile.png"),
    fullPage: true,
  });

  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  const darkAudit = await new AxeBuilder({ page }).analyze();
  expect(
    darkAudit.violations.map(({ id, nodes }) => ({
      id,
      nodes: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })),
    })),
  ).toEqual([]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({
    path: testInfo.outputPath("company-portal-detail-dark.png"),
    fullPage: true,
  });

  await tabs.getByRole("link", { name: "Merchandising" }).click();
  await expect(page.locator("header").getByRole("button", { name: "Add item" })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("company-portal-merch.png"), fullPage: true });
  await tabs.getByRole("link", { name: "Challenges" }).click();
  await expect(page.locator("header").getByRole("button", { name: "New challenge" })).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("company-portal-challenges.png"),
    fullPage: true,
  });
});
