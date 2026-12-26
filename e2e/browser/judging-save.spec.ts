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
  const toggleViewProject = async () => {
    await page.locator(judgingAnchorSelector(JUDGING_ANCHORS.viewProject)).click();
    await page.getByRole("menuitemcheckbox", { name: "Show project details", exact: true }).click();
    await expect(page.getByRole("menu")).toHaveCount(0);
  };
  await page.goto("/judging");
  await expect(
    page.getByRole("link", { name: `GitHub ${webEn.opensInNewTab}`, exact: true }),
  ).toHaveCount(1);
  await expect(
    page.getByRole("link", { name: `Pitch deck ${webEn.opensInNewTab}`, exact: true }),
  ).toHaveCount(1);
  // A YouTube video is embedded, so it is never a link.
  await expect(page.getByRole("link", { name: /^Demo video/ })).toHaveCount(0);
  await expect(page.getByText("42", { exact: true })).toBeVisible();
  await page.screenshot({ path: "artifacts/judging-view.png", fullPage: true });
  await expect(page.getByRole("listitem").filter({ hasText: /^TypeScript$/ })).toBeHidden();
  await expect(page.getByText("A project with real-time collaboration.")).toBeHidden();
  await toggleViewProject();
  for (const technology of ["TypeScript", "PostgreSQL"])
    await expect(
      page.getByRole("listitem").filter({ hasText: new RegExp(`^${technology}$`) }),
    ).toBeVisible();
  await page.screenshot({ path: "artifacts/judging-project-details.png", fullPage: true });
  await toggleViewProject();
  const submit = page.getByRole("button", { name: "Submit review", exact: true });
  await expect(page.getByText("1 required field unanswered", { exact: false })).toBeVisible();
  await submit.click();
  await expect(page.getByText("Choose a score", { exact: true })).toBeVisible();
  expect(patches).toHaveLength(0);
  await page.getByRole("button", { name: "6", exact: true }).click();
  await expect.poll(() => patches.length).toBe(1);
  expect(patches[0]).toEqual({ scores: { score: 6 }, submit: false });
  const notes = page.getByLabel("Private notes", { exact: true });
  await notes.click();
  await notes.fill("Strong presentation");
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect.poll(() => judging.review.notes).toBe("Strong presentation");
  judging.state.rejectSave = true;
  await page.getByRole("button", { name: "7", exact: true }).click();
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  const saveError = page
    .getByRole("alert")
    .filter({ hasText: "Another judge is editing this field, or your turn to edit it ran out." });
  await expect(saveError).toBeVisible();
  await expect(
    page.getByText("Another judge is editing this field, or your turn to edit it ran out.", {
      exact: true,
    }),
  ).toHaveCount(1);
  await saveError.scrollIntoViewIfNeeded();
  await expect(page.getByText("Draft saved.", { exact: true })).toHaveCount(0);
  await page.screenshot({ path: "artifacts/judging-save-error.png", fullPage: true });
  judging.state.rejectSave = false;
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(saveError).toHaveCount(0);
  await expect.poll(() => judging.review.scores.score).toBe(7);
  await page.screenshot({ path: "artifacts/judging-save-recovered.png", fullPage: true });
  await submit.click();
  // H36: the team is inside but has not started.
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Submit review", exact: true })
    .click();
  await expect.poll(() => judging.review.status).toBe("submitted");
});
