import type { Page } from "@playwright/test";
import webEn from "../../packages/shared/locales/en/web.json" with { type: "json" };
import { expect, test } from "./fixtures";
import { setupJudging } from "./judging-helpers";

const score = (page: Page, value: number) =>
  page.getByRole("button", { name: String(value), exact: true });
const drafts = (page: Page) =>
  page.evaluate(() => Object.keys(localStorage).filter((key) => key.includes("review-draft")));

async function scoreOfflineAndLeave(page: Page) {
  await page.goto("/judging");
  await expect(score(page, 6)).toBeEnabled();
  await page.context().setOffline(true);
  await score(page, 6).click();
  await expect(page.getByText(webEn.offlineEvaluationKept)).toBeVisible();
  await page.screenshot({ path: "artifacts/judging-draft-offline.png" });
  page.once("dialog", (dialog) => void dialog.accept());
  await page.goto("about:blank");
  await page.context().setOffline(false);
}

test("an evaluation edited offline comes back after a reload and is saved (H36)", async ({
  page,
}) => {
  const judging = await setupJudging(page);
  await scoreOfflineAndLeave(page);
  expect(judging.patches).toHaveLength(0);
  await page.goto("/judging");
  await expect(score(page, 6)).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => judging.review.scores.score).toBe(6);
  await expect.poll(() => drafts(page)).toEqual([]);
});

test("a draft never replaces a newer evaluation without asking (H36)", async ({ page }) => {
  const judging = await setupJudging(page);
  await scoreOfflineAndLeave(page);
  judging.review.scores.score = 9;
  judging.review.status = "submitted";
  await page.goto("/judging");
  await expect(page.getByText(webEn.evaluationConflictDescription)).toBeVisible();
  await page.screenshot({ path: "artifacts/judging-draft-conflict.png" });
  await page.getByRole("button", { name: webEn.loadLatestEvaluation }).click();
  await expect(score(page, 9)).toHaveAttribute("aria-pressed", "true");
  expect(judging.patches).toHaveLength(0);
  expect(await drafts(page)).toEqual([]);
});
