import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";
import { responsesApiJson } from "./responses-stub";

const longName =
  "Ingeniería de Sistemas de Telecomunicación y Tecnologías de la Información ".repeat(2);

// H12
for (const directory of ["degrees", "universities"] as const) {
  for (const width of [390, 1440]) {
    test(`${directory} merge at ${width}px`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.addInitScript(() => {
        localStorage.setItem("hackos-language", "en");
        localStorage.setItem("hackos.cookie-notice.dismissed", "true");
      });
      const merges: { path: string; body: unknown }[] = [];
      let entries = [
        { id: 1, name: `Original ${longName}`, usage: 214 },
        { id: 2, name: longName, usage: 27 },
        { id: 3, name: "Short", usage: 8 },
      ];
      await page.route("**/api/**", (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path === "/api/me/public-profile") return route.fallback();
        if (path === "/api/me")
          return route.fulfill({
            json: { ...shellUser, capabilities: [CAPABILITIES.INTOLERANCES_MANAGE] },
          });
        if (path.endsWith("/merge")) {
          const body = route.request().postDataJSON() as { sourceIds: number[] };
          merges.push({ path, body });
          entries = entries.filter((entry) => !body.sourceIds.includes(entry.id));
          return route.fulfill({ json: {} });
        }
        if (path === `/api/${directory}`) return route.fulfill({ json: { [directory]: entries } });
        return route.fulfill({ json: {} });
      });
      await page.goto(`/settings/libraries?tab=${directory}`);
      const dialog = page.getByRole("alertdialog");
      const confirm = dialog.getByRole("button", { name: "Merge", exact: true });

      const row = page.getByRole("row").filter({ hasText: "Short" });
      await row.hover();
      await row.getByRole("button", { name: "Actions for Short" }).click();
      await page.getByRole("menuitem", { name: "Merge with…" }).click();
      await expect(dialog.getByRole("radio")).toHaveCount(1);
      const height = (await dialog.boundingBox())?.height;
      await confirm.click();
      await expect(dialog.getByRole("alert")).toHaveText("Add at least one more value to merge.");
      expect((await dialog.boundingBox())?.height).toBe(height);
      const search = dialog.getByRole("combobox");
      await search.click();
      await page.getByRole("combobox", { name: /Search/ }).fill("original ingenieria");
      const option = page.getByRole("option", { name: /^Original/ });
      await expect(option).toBeVisible();
      // Visibility alone would pass for an option clipped by the dialog.
      expect(
        await option.evaluate((node) => {
          const box = node.getBoundingClientRect();
          return node.contains(
            document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2),
          );
        }),
      ).toBe(true);
      await option.click();
      await expect(dialog.getByRole("radio", { name: /^Original/ })).toBeChecked();
      await expect(dialog).toContainText("8 answers will move to");
      expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
      await page.screenshot({
        path: info.outputPath(`${directory}-${width}-row.png`),
        style: "nextjs-portal { visibility: hidden }",
      });
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await expect(dialog).toBeHidden();

      for (const box of await page.locator("tbody").getByRole("checkbox").all()) await box.click();
      await expect(page.getByText("3 selected").first()).toBeVisible();
      await page.getByRole("button", { name: "Merge", exact: true }).click();
      await expect(dialog).toContainText(`Merge 3 ${directory}`);
      await expect(dialog).toContainText("35 answers will move to");
      await dialog.getByText("Short", { exact: true }).click();
      await expect(dialog).toContainText("241 answers will move to “Short”.");
      await expect(confirm).toBeInViewport();
      await page.screenshot({
        path: info.outputPath(`${directory}-${width}-selection.png`),
        style: "nextjs-portal { visibility: hidden }",
      });
      await confirm.click();
      await expect(dialog).toBeHidden();
      expect(merges).toEqual([{ path: `/api/${directory}/3/merge`, body: { sourceIds: [1, 2] } }]);
      await expect(page.locator("tbody").getByRole("checkbox")).toHaveCount(1);
      await expect(page.getByRole("searchbox")).toBeVisible();
    });
  }
}

test("degree selection in an application response editor", async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    localStorage.setItem("hackos-language", "en");
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  });
  const template = [
    { key: "degree", kind: "degree", label: { en: "Degree", es: "Grado", gl: "Grao" } },
  ];
  const response = {
    id: 10,
    user_id: 22,
    name: "Avery Applicant",
    email: "avery@example.test",
    status: "review",
    responses: { degree: 1 },
    shirt_size: null,
    food_intolerances: [],
    food_intolerance_notes: null,
    staff_notes: null,
    submitted_at: "2026-11-03T10:00:00Z",
    decision_sent_at: null,
    confirmation_expires_at: null,
    confirmed_at: null,
    declined_at: null,
    avg_score: null,
    review_count: 0,
    reviews: [],
  };
  let saved: unknown;
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    if (path === "/api/me")
      return route.fulfill({
        json: {
          ...shellUser,
          capabilities: [
            CAPABILITIES.APPLICATIONS_MANAGE,
            CAPABILITIES.APPLICATIONS_REVIEW,
            CAPABILITIES.APPLICATIONS_EDIT_RESPONSE,
          ],
        },
      });
    if (path === "/api/public/degrees")
      return route.fulfill({
        json: {
          degrees: [
            { id: 1, name: "Original" },
            { id: 2, name: longName },
          ],
        },
      });
    if (path === "/api/applications/1")
      return route.fulfill({
        json: {
          id: 1,
          name: "Participant form",
          template,
          sections: [],
          grants_role_ids: [],
          ask_shirt_size: false,
          ask_food_intolerances: false,
        },
      });
    if (path.startsWith("/api/applications/1/responses"))
      return route.fulfill({
        json: responsesApiJson(new URL(route.request().url()), [response]),
      });
    if (route.request().method() === "PUT") {
      saved = route.request().postDataJSON();
      return route.fulfill({ json: response });
    }
    return route.fulfill({ json: {} });
  });
  await page.goto("/applications/1?tab=review&response=10");
  const dialog = page.getByRole("dialog", { name: "Avery Applicant", exact: true });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "More actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Edit answers", exact: true }).click();
  const picker = dialog.getByRole("combobox", { name: "Degree", exact: true });
  await picker.click();
  await page.getByRole("option", { name: longName, exact: true }).click({ timeout: 5000 });
  await expect(picker).toContainText(longName);
  await page.screenshot({
    path: info.outputPath("application-degree.png"),
    style: "nextjs-portal { visibility: hidden }",
  });
  await dialog.getByRole("button", { name: "Save answers", exact: true }).first().click();
  await expect.poll(() => saved).toMatchObject({ responses: { degree: 2 } });
});
