import { skipCardHandover } from "./card-handover";
import { expect, test } from "./fixtures";

const labels = { es: "Dieta vegana", gl: "Dieta vegana (galego)", en: "Vegan diet" };

for (const initial of ["es", "gl", "en"] as const) {
  test(`invitation language follows the top-bar selector from ${initial} (H7/H10)`, async ({
    page,
  }, testInfo) => {
    await page.addInitScript((language) => {
      localStorage.setItem("hackos-language", language);
      // H7/H10: set before hydration, so a late cookie banner cannot cover the form.
      localStorage.setItem("hackos.cookie-notice.dismissed", "true");
    }, initial);
    await page.route("**/api/me", (route) => route.fulfill({ status: 401, json: {} }));
    await page.route("**/api/public/event", (route) =>
      route.fulfill({ json: { shirtSizes: ["M"] } }),
    );
    await page.route("**/api/invites/lookup?*", (route) =>
      route.fulfill({
        json: {
          email: "invite@example.test",
          kind: "staff",
          reusable: false,
          roleNames: ["Mentor"],
          expired: false,
          requireShirtSize: false,
          requireDietary: true,
        },
      }),
    );
    await page.route("**/api/public/food-intolerances", (route) =>
      route.fulfill({ json: { intolerances: [{ id: 7, label: labels }] } }),
    );
    let submitted: Record<string, unknown> | undefined;
    await page.route("**/api/invites/accept", async (route) => {
      submitted = route.request().postDataJSON();
      await route.fulfill({ json: {} });
    });
    await skipCardHandover(page);
    await page.goto("/claim-account?token=language-test");
    const form = page.locator("form");
    await expect(form.getByRole("combobox")).toHaveText(
      { es: "Castellano", gl: "Galego", en: "English" }[initial],
    );
    await form.locator('input[autocomplete="given-name"]').fill("Test");
    await form.locator('input[autocomplete="family-name"]').fill("Invite");
    await form.locator('button[type="submit"]').click();
    await form.locator('input[autocomplete="new-password"]').nth(0).fill("Secret123!");
    await form.locator('input[autocomplete="new-password"]').nth(1).fill("Secret123!");
    await form.locator('button[type="submit"]').click();
    await form
      .getByText(
        { es: "Tengo restricciones", gl: "Teño restricións", en: "I have restrictions" }[initial],
        { exact: true },
      )
      .click();
    await form.getByRole("combobox").click();
    await page.getByRole("option", { name: labels[initial], exact: true }).click();
    await page.keyboard.press("Escape");
    await page
      .locator("header")
      .getByRole("button", { name: /language|idioma/i })
      .click();
    await page.getByRole("menuitemradio", { name: "English", exact: true }).click();
    await expect(form.getByText(labels.en, { exact: true })).toBeVisible();
    await expect(
      form.getByRole("button", { name: "Create an account", exact: true }),
    ).toBeVisible();

    await page
      .locator("header")
      .getByRole("button", { name: /language|idioma/i })
      .click();
    await page.getByRole("menuitemradio", { name: "Galego", exact: true }).click();
    await expect(form.getByText(labels.gl, { exact: true })).toBeVisible();
    await expect(form.locator('input[autocomplete="given-name"]')).toHaveValue("Test");
    await page.screenshot({
      path: testInfo.outputPath("invitation-gl.png"),
      fullPage: true,
    });
    const savedLanguage = initial === "gl" ? "es" : "gl";
    if (savedLanguage === "es") {
      await page
        .locator("header")
        .getByRole("button", { name: /language|idioma/i })
        .click();
      await page.getByRole("menuitemradio", { name: "Castellano", exact: true }).click();
      await expect(form.getByText(labels.es, { exact: true })).toBeVisible();
    }
    await form.locator('button[type="submit"]').click();
    await expect
      .poll(() => submitted)
      .toMatchObject({
        language: savedLanguage,
        foodIntolerances: [7],
        name: "Test",
        surname: "Invite",
      });
  });
}
