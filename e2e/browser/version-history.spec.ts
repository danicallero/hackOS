import { mkdir } from "node:fs/promises";
import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";

const challenge = {
  id: 17,
  title: { en: "Demo Challenge", es: "Reto de demostración", gl: "Desafío de demostración" },
  title_i18n: { en: "Demo Challenge", es: "Reto de demostración", gl: "Desafío de demostración" },
  description: "Current description",
  description_i18n: {
    en: "Current description",
    es: "Descripción actual",
    gl: "Descrición actual",
  },
  criteria: "Current criteria",
  criteria_i18n: { en: "Current criteria", es: "Criterios actuales", gl: "Criterios actuais" },
  prizes: [{ name: "Demo prize" }],
  judging_panel_criteria: [],
  target_seconds_per_team: 480,
  max_in_waiting_area: 2,
  mandatory: false,
  visibility: "hidden",
  available_from: null,
  enterprise: { id: 5, name: "Demo Company", logoUrl: null, logoNegativeUrl: null },
  created_at: "2026-12-01T10:00:00.000Z",
  updated_at: "2026-12-13T10:00:00.000Z",
};

const challengeVersions = {
  versions: [
    {
      id: 2,
      editor_id: shellUser.id,
      name: "Demo",
      surname: "Staff",
      created_at: "2026-12-13T10:00:00.000Z",
      restorable: false,
      snapshot: {
        title: "Demo Challenge",
        title_i18n: challenge.title_i18n,
        description: "Current description",
        description_i18n: challenge.description_i18n,
        criteria: "Current criteria",
        criteria_i18n: challenge.criteria_i18n,
        prizes: [{ name: "Demo prize" }],
        judging_panel_criteria: [],
        target_seconds_per_team: 480,
        max_in_waiting_area: 2,
        available_from: null,
      },
    },
    {
      id: 1,
      editor_id: shellUser.id,
      name: "Demo",
      surname: "Staff",
      created_at: "2026-12-12T10:00:00.000Z",
      restorable: true,
      snapshot: {
        title: "Demo Challenge",
        title_i18n: challenge.title_i18n,
        description: "Previous description",
        description_i18n: {
          en: "Previous description",
          es: "Descripción anterior",
          gl: "Descrición anterior",
        },
        criteria: "Previous criteria",
        criteria_i18n: {
          en: "Previous criteria",
          es: "Criterios anteriores",
          gl: "Criterios anteriores",
        },
        prizes: [{ name: "Demo prize" }],
        judging_panel_criteria: [],
        target_seconds_per_team: 480,
        max_in_waiting_area: 2,
        available_from: null,
      },
    },
  ],
};

async function setupApiMocks(page: import("@playwright/test").Page, user: object) {
  await page.addInitScript(() => {
    localStorage.setItem("hackos-language", "en");
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  });
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    if (path === "/api/realtime/stream")
      return route.fulfill({
        contentType: "text/event-stream",
        body: "event: ready\ndata: {}\n\n",
      });
    if (path === "/api/me") return route.fulfill({ json: user });
    if (path === "/api/me/notifications") return route.fulfill({ json: { items: [], total: 0 } });
    if (path === "/api/me/applications") return route.fulfill({ json: { responses: [] } });
    if (path === "/api/me/ui-prefs") return route.fulfill({ json: {} });
    if (path === "/api/sponsor-merch/instructions")
      return route.fulfill({ json: { body: { en: "Demo instructions", es: "", gl: "" } } });
    if (path === "/api/sponsor-merch/versions")
      return route.fulfill({
        json: {
          total: 1,
          versions: [
            {
              id: 8,
              merchId: 7,
              enterpriseId: 5,
              action: "deleted",
              snapshot: { item: "Demo Tote", location: "totebag", observations: "Pack separately" },
              previousSnapshot: {
                item: "Demo Tote",
                location: "stand",
                observations: "Previous packing notes",
              },
              createdAt: "2026-12-13T09:00:00.000Z",
              name: "Demo",
              surname: "Rep",
              restorable: true,
            },
          ],
        },
      });
    if (path === "/api/enterprises/mine")
      return route.fulfill({ json: { enterprises: [{ id: 5, name: "Demo Company" }] } });
    if (path === "/api/sponsor-merch")
      return route.fulfill({ json: { enterprises: [{ id: 5, name: "Demo Company" }], items: [] } });
    if (path === "/api/challenges/17") return route.fulfill({ json: challenge });
    if (path === "/api/challenges/17/versions") return route.fulfill({ json: challengeVersions });
    return route.fulfill({ json: { items: [], total: 0 } });
  });
}

test("merchandising history side panel shows a deleted record and its changes (H74)", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "chromium", "Screenshot capture uses desktop Chromium");
  await setupApiMocks(page, { ...shellUser, isSponsorRep: true });
  await page.goto("/sponsor-logistics?tab=merch");
  await page.getByRole("button", { name: "Version history" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByText("Demo Tote", { exact: true })).toBeVisible();
  await expect(page.getByText("Item deleted")).toBeVisible();
  await expect(page.getByText("Pack separately", { exact: true })).toBeVisible();
  await mkdir("/tmp/h74-screenshots", { recursive: true });
  await page.screenshot({ path: `/tmp/h74-screenshots/merch-history-${info.project.name}.png` });
});

test("challenge history side panel compares snapshots and offers one restore (H74)", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "chromium", "Screenshot capture uses desktop Chromium");
  await setupApiMocks(page, {
    ...shellUser,
    capabilities: [CAPABILITIES.CHALLENGES_MANAGE],
  });
  await page.goto("/challenges/17");
  await page
    .getByRole("navigation", { name: "Challenge sections" })
    .getByRole("link", { name: "Publish" })
    .click();
  await page.getByRole("button", { name: "Version history" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByText("Previous description", { exact: true })).toBeVisible();
  const restoreActions = page.getByRole("button", { name: /Restore Demo Challenge/ });
  await expect(restoreActions).toHaveCount(2);
  await expect(restoreActions.nth(0)).toBeDisabled();
  await expect(restoreActions.nth(1)).toBeEnabled();
  await mkdir("/tmp/h74-screenshots", { recursive: true });
  await page.screenshot({
    path: `/tmp/h74-screenshots/challenge-history-${info.project.name}.png`,
  });
});
