import {
  JUDGING_ANCHORS,
  judgingAnchorSelector,
} from "../../apps/web/src/app/(app)/judging/judging-anchors";
import webEn from "../../packages/shared/locales/en/web.json" with { type: "json" };
import { expect, test } from "./fixtures";
import { setupJudging } from "./judging-helpers";

// H36
test("saves judging edits and displays save failures once", async ({ page }) => {
  const judging = await setupJudging(page);
  const { patches } = judging;
  await page.goto("/judging");
  await expect(
    page.getByRole("link", { name: `GitHub ${webEn.opensInNewTab}`, exact: true }),
  ).toHaveCount(1);
  await expect(
    page.getByRole("link", { name: `Pitch deck ${webEn.opensInNewTab}`, exact: true }),
  ).toHaveCount(1);
  // A YouTube video is embedded, so it is never a link.
  await expect(page.getByRole("link", { name: /^Demo video/ })).toHaveCount(0);
  await page.getByRole("tab", { name: webEn.projectLabel, exact: true }).click();
  await expect(page.getByText(/^42 /)).toBeVisible();
  await page.screenshot({ path: "artifacts/judging-view.png", fullPage: true });
  for (const technology of ["TypeScript", "PostgreSQL"])
    await expect(
      page.getByRole("listitem").filter({ hasText: new RegExp(`^${technology}$`) }),
    ).toBeVisible();
  expect(patches).toHaveLength(0);
  await page.getByRole("button", { name: "6", exact: true }).click();
  await expect.poll(() => patches).toEqual([{ scores: { score: 6 } }]);
  await expect(page.getByText(webEn.evaluationComplete, { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: webEn.privateNotesLabel, exact: true }).click();
  await page
    .locator(judgingAnchorSelector(JUDGING_ANCHORS.privateNotes))
    .fill("Strong presentation");
  await expect.poll(() => patches.at(-1)).toEqual({ privateNotes: "Strong presentation" });
  // Completing the evaluation leaves the team in the room (H36).
  await expect(page.getByRole("button", { name: webEn.startPresentation })).toBeVisible();

  judging.state.rejectSave = true;
  await page.getByRole("button", { name: "7", exact: true }).click();
  const saveError = page.getByRole("alert").filter({ hasText: webEn.retry });
  await expect(saveError).toHaveCount(1);
  await expect(page.getByText("reworded server text")).toHaveCount(0);
  await page.screenshot({ path: "artifacts/judging-save-error.png", fullPage: true });
  judging.state.rejectSave = false;
  await saveError.getByRole("button", { name: webEn.retry }).click();
  await expect(saveError).toHaveCount(0);
  await expect.poll(() => judging.review.scores.score).toBe(7);
});
