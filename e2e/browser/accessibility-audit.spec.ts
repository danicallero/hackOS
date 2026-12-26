import AxeBuilder from "@axe-core/playwright";
import { auditFixture } from "./audit-fixture";
import { expect, test } from "./fixtures";

for (const path of ["/", "/login", "/inbox/preferences", "/timetable"]) {
  test(`${path} retains content at narrow width and enlarged text`, async ({ page }, info) => {
    await auditFixture(page, path.startsWith("/inbox"), "light");
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-locale-ready", "true");
    await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
    await page.screenshot({
      path: `/tmp/tetra-reflow-${path.replace(/\W/g, "-")}-${info.project.name}.png`,
      fullPage: true,
    });
    const clippedControls = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("a,button,input,select,textarea")]
        .filter((element) => {
          const rect = element.getBoundingClientRect();
          return (
            rect.width > 0 &&
            rect.height > 0 &&
            getComputedStyle(element).visibility === "visible" &&
            !element.closest('[inert],[aria-hidden="true"]') &&
            (rect.left < -1 || rect.right > innerWidth + 1)
          );
        })
        .map((element) => ({
          name: element.getAttribute("aria-label") ?? element.textContent?.trim(),
          tag: element.tagName,
        })),
    );
    expect(clippedControls).toEqual([]);
  });
}

// H1–H5/H8/H47/H49/H51: these deterministic states do not certify every route or user content.
for (const theme of ["light", "dark"]) {
  for (const scenario of [
    { path: "/", authenticated: false, ready: "Accessibility audit event" },
    { path: "/login", authenticated: false, form: true },
    { path: "/signup", authenticated: false, form: true },
    { path: "/forgot-password", authenticated: false, form: true },
    { path: "/terms", authenticated: false },
    { path: "/privacy", authenticated: false },
    // #1480
    { path: "/missing-audit-page", authenticated: false, ready: "We couldn't find this page" },
    { path: "/design-system", authenticated: false },
    { path: "/timetable", authenticated: false },
    { path: "/event", authenticated: true, ready: "Challenges and prizes" },
    { path: "/inbox", authenticated: true },
    { path: "/inbox/preferences", authenticated: true, ready: "Notification channels" },
    { path: "/users", authenticated: true, text: "Alex Roster" },
    { path: "/permissions", authenticated: true },
    { path: "/schedule", authenticated: true, text: "Inclusive design workshop" },
  ]) {
    test(`${scenario.path} exposes accessible rendered structure in ${theme}`, async ({
      page,
    }, info) => {
      await auditFixture(page, scenario.authenticated, theme);
      await page.goto(scenario.path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      if ("form" in scenario) await expect(page.getByRole("textbox").first()).toBeVisible();
      if ("text" in scenario)
        // The table and card layouts both exist; only one is displayed.
        await expect(
          page.getByText(scenario.text, { exact: true }).locator("visible=true").first(),
        ).toBeVisible();
      if ("ready" in scenario)
        await expect(
          page.getByRole("heading", { name: scenario.ready, exact: true }),
        ).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("data-locale-ready", "true");
      await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${theme}\\b`));
      await expect(page.getByRole("main")).toHaveCount(1);
      const results = await new AxeBuilder({ page }).analyze();
      await info.attach("accessibility-results", {
        body: JSON.stringify(
          { violations: results.violations, incomplete: results.incomplete },
          null,
          2,
        ),
        contentType: "application/json",
      });
      expect(
        results.violations.map(({ id, nodes }) => ({
          id,
          nodes: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })),
        })),
      ).toEqual([]);
    });
  }
}
