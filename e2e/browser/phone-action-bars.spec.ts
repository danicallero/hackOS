import type { Locator, Page } from "@playwright/test";
import commonEn from "../../packages/shared/locales/en/common.json" with { type: "json" };
import webEn from "../../packages/shared/locales/en/web.json" with { type: "json" };
import commonEs from "../../packages/shared/locales/es/common.json" with { type: "json" };
import webEs from "../../packages/shared/locales/es/web.json" with { type: "json" };
import commonGl from "../../packages/shared/locales/gl/common.json" with { type: "json" };
import webGl from "../../packages/shared/locales/gl/web.json" with { type: "json" };
import { expect, shellUser, test } from "./fixtures";
import { setupJudging } from "./judging-helpers";

// #1868 (H12, H20, H36, H72)
const LANGUAGES = {
  en: { ...commonEn, ...webEn },
  es: { ...commonEs, ...webEs },
  gl: { ...commonGl, ...webGl },
};
const WIDTHS = [390, 360];
const text = (value: string) => ({ en: value, es: value, gl: value });
const question = {
  key: "why",
  kind: "textarea",
  label: text("Why?"),
  required: true,
  section_key: "about",
};
const sections = [{ key: "about", title: text("About") }];

async function serve(page: Page, language: string, bodies: Record<string, unknown>) {
  await page.addInitScript((value) => {
    localStorage.setItem("hackos-language", value);
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  }, language);
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile" || path === "/api/realtime/stream")
      return route.fallback();
    if (path === "/api/me")
      return route.fulfill({
        json: { ...shellUser, language, capabilities: [], hasProject: true },
      });
    // A save that never ends keeps the unsaved state on screen.
    if (route.request().method() !== "GET") return;
    return route.fulfill({ json: bodies[path] ?? { items: [], unreadCount: 0 } });
  });
}

/** Everything drawn in the bar sits on the row of its tallest button. */
async function expectOneButtonHigh(bar: Locator, names: string[]) {
  for (const name of names)
    await expect(bar.getByRole("button", { name, exact: true })).toBeInViewport({ ratio: 1 });
  const { content, button } = await bar.evaluate((node) => {
    const style = getComputedStyle(node);
    const edges = [
      style.paddingTop,
      style.paddingBottom,
      style.borderTopWidth,
      style.borderBottomWidth,
    ].reduce((sum, value) => sum + Number.parseFloat(value), 0);
    return {
      content: node.getBoundingClientRect().height - edges,
      button: Math.max(
        ...[...node.querySelectorAll("button")].map((item) => item.getBoundingClientRect().height),
      ),
    };
  });
  expect(content, `at ${bar.page().viewportSize()?.width} px`).toBeLessThanOrEqual(button + 1);
}

for (const [language, copy] of Object.entries(LANGUAGES)) {
  test(`the judging bar is one button high on a phone (${language})`, async ({ page }) => {
    const judging = await setupJudging(page);
    await page.addInitScript((value) => localStorage.setItem("hackos-language", value), language);
    await page.route("**/api/me", (route) =>
      route.fulfill({
        json: { ...shellUser, language, capabilities: ["judge:panel", "projects:read"] },
      }),
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/judging");
    const bar = page.getByRole("complementary", { name: copy.scoring }).locator("footer");
    const submit = bar.getByRole("button", { name: copy.submitReview, exact: true });
    await expect(submit).toHaveAccessibleDescription(
      copy.requiredFieldUnansweredOne.replace("{count}", "1"),
    );
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 844 });
      await expectOneButtonHigh(bar, [copy.saveDraft, copy.submitReview]);
    }
    await page.screenshot({ path: `artifacts/action-bars/judging-${language}.png` });

    await page.getByRole("button", { name: "6", exact: true }).click();
    await expect(bar.getByRole("status")).toContainText(copy.saved);
    // H32: scoring a team that has not started raises the reminder over the bar.
    await expect(bar.getByRole("button", { name: copy.startPresentation })).toBeInViewport({
      ratio: 1,
    });
    await submit.click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: copy.submitReview, exact: true })
      .click();
    await expect.poll(() => judging.review.status).toBe("submitted");
    await expect(bar.getByText(copy.challengeReviewSubmitted, { exact: true })).toBeVisible();
    await expectOneButtonHigh(bar, [copy.saveCorrection]);
  });

  test(`the application bar is one button high on a phone (${language})`, async ({ page }) => {
    const form = { sections, template: [question] };
    await serve(page, language, {
      "/api/public/applications/1": {
        id: 1,
        name: "Hacker",
        open_at: null,
        close_at: null,
        ...form,
      },
      "/api/applications/1/response": {
        id: 1,
        application_id: 1,
        status: "draft",
        can_delete_draft: true,
        responses: {},
        ...form,
      },
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/my-applications/1");
    await page.getByRole("textbox", { name: "Why?" }).fill("To build");
    const bar = page.locator(".form-action-footer");
    await expect(bar.getByRole("status")).toHaveText(copy.unsavedChanges);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 844 });
      await expectOneButtonHigh(bar, [copy.saveDraft, copy.submitApplication]);
    }
    await page.screenshot({ path: `artifacts/action-bars/application-${language}.png` });
  });

  test(`the project bar is one button high on a phone (${language})`, async ({ page }) => {
    await serve(page, language, {
      "/api/me/projects/10": {
        id: 10,
        name: "Neural Beans",
        description: "",
        submissionStatus: "draft",
        isMember: true,
        canEdit: true,
        canSubmit: true,
        presentationTimingPreference: "early",
        responses: {},
        revision: 0,
        template: [question],
        sections,
        members: [],
        challenges: [],
      },
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/my-project/10");
    await page.getByRole("textbox", { name: "Why?" }).fill("To build");
    const bar = page.locator(".form-action-footer");
    await expect(bar.getByRole("status")).not.toBeEmpty();
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 844 });
      await expectOneButtonHigh(bar, [copy.saveDraft, copy.projectSubmitCta]);
    }
  });
}
