import { expect, shellUser, test } from "./fixtures";

// H44, H63
test("company representative profile and return navigation", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.addInitScript(() => {
    localStorage.setItem("hackos-language", "en");
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  });
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    if (path === "/api/public/challenges") return route.fulfill({ json: { items: [] } });
    if (path === "/api/me") return route.fulfill({ json: shellUser });
    if (path === "/api/event")
      return route.fulfill({ json: { name: "HackUDC", timezone: "Europe/Madrid" } });
    if (path === "/api/logo" || path === "/api/logo-dark")
      return route.fulfill({
        contentType: "image/svg+xml",
        body: `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><text x="0" y="26" fill="${path.endsWith("-dark") ? "white" : "black"}" font-size="14">GPUL</text></svg>`,
      });
    if (path === "/api/users/42/photo")
      return route.fulfill({
        contentType: "image/svg+xml",
        headers: {
          "access-control-allow-origin": new URL(page.url()).origin,
          "access-control-allow-credentials": "true",
        },
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><path fill="#b87532" d="M0 0h32v32H0z"/></svg>',
      });
    if (path === "/api/enterprises/7/profile")
      return route.fulfill({
        json: {
          id: 7,
          name: "GPUL",
          logoUrl: null,
          website: null,
          description: null,
          representatives: [{ userId: 42, name: "Ana Pérez", avatarUrl: "/api/users/42/photo" }],
          challenges: [],
          activities: [],
        },
      });
    if (path === "/api/directory/42")
      return route.fulfill({
        json: {
          userId: 42,
          displayName: "Ana Pérez",
          photoUrl: "/api/users/42/photo",
          headline: "Software engineer",
          bio: null,
          socials: [],
          projects: [],
          challenges: [],
          enterprises: [
            {
              id: 7,
              name: "GPUL",
              logoUrl: "http://localhost:3000/api/logo",
              logoNegativeUrl: "http://localhost:3000/api/logo-dark",
            },
          ],
        },
      });
    return route.fulfill({ json: {} });
  });
  await page.goto("/companies/7");
  await page.getByRole("link", { name: "Ana Pérez" }).click();
  await expect(page).toHaveURL(/people\/42\?company=7/);
  const back = page.locator("[data-back-link]");
  await expect(back).toHaveAccessibleName(/GPUL/);
  await page.screenshot({ path: info.outputPath("person-company.png"), fullPage: true });
  await back.click();
  await expect(page).toHaveURL(/companies\/7$/);
  await page.goto("/people/42");
  await expect(page.locator("[data-back-link]")).toHaveAttribute("href", "/people");
  await page.getByRole("link", { name: "GPUL", exact: true }).click();
  await expect(page).toHaveURL(/companies\/7$/);
  await expect(back).toHaveAccessibleName(/Ana Pérez/);
  await expect(back).toHaveAttribute("href", "/people/42");
  await page.getByRole("link", { name: "Ana Pérez", exact: true }).click();
  await expect(back).toHaveAccessibleName(/GPUL/);
  await back.click();
  await expect(page).toHaveURL(/companies\/7$/);
  await expect(back).toHaveAccessibleName(/Ana Pérez/);
  await page.screenshot({ path: info.outputPath("company-from-person.png"), fullPage: true });
  await back.click();
  await expect(page).toHaveURL(/people\/42$/);
  await expect(back).toHaveAttribute("href", "/people");
  await page.route("**/api/helpdesk/helpers/42", (route) =>
    route.fulfill({
      json: {
        profile: {
          userId: 42,
          displayName: "Ana Pérez",
          photoUrl: "/api/users/42/photo",
          socials: [],
          projects: [],
          challenges: [],
          enterprises: [
            {
              id: 7,
              name: "GPUL",
              logoUrl: "http://localhost:3000/api/logo",
              logoNegativeUrl: "http://localhost:3000/api/logo-dark",
            },
          ],
        },
        affiliation: "GPUL",
        affiliationLogoUrl: "http://localhost:3000/api/logo",
        affiliationLogoNegativeUrl: "http://localhost:3000/api/logo-dark",
        visibleRoleName: "Organizer",
        present: true,
        topics: [],
        challenges: [],
        availability: [
          { startsAt: "2027-02-26T20:00:00.000Z", endsAt: "2027-02-26T22:00:00.000Z" },
          { startsAt: "2027-02-27T11:00:00.000Z", endsAt: "2027-02-27T13:00:00.000Z" },
        ],
      },
    }),
  );
  await page.goto("/help-desk/helpers/42");
  const role = page.getByText("Organizer", { exact: true });
  await expect(role).toBeVisible();
  // H63
  await expect(page.locator('a[href="/companies/7"]')).toBeVisible();
  const schedule = page.getByRole("region", { name: "Planned availability" });
  await expect(schedule.getByText("09:00 PM–11:00 PM")).toBeVisible();
  await expect(schedule.getByText("12:00 PM–02:00 PM")).toBeVisible();
  const middle = async (target: typeof role) => {
    const box = await target.boundingBox();
    return box ? box.x + box.width / 2 : Number.NaN;
  };
  for (const width of [1920, 1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(async () =>
        Math.abs(
          (await middle(schedule)) - (await middle(page.getByRole("heading", { level: 1 }))),
        ),
      )
      .toBeLessThan(1);
    expect(
      await schedule
        .locator("p")
        .evaluateAll((lines) => lines.every((line) => line.scrollWidth <= line.clientWidth)),
    ).toBe(true);
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.screenshot({ path: info.outputPath("helper-role.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: info.outputPath("helper-role-narrow.png"), fullPage: true });
  await page.evaluate(() => localStorage.setItem("theme", "dark"));
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(role).toBeVisible();
  await expect(page.locator('img[src="http://localhost:3000/api/logo-dark"]')).toBeVisible();
  await expect(page.locator('img[src="http://localhost:3000/api/logo"]')).toBeHidden();
  await page.screenshot({ path: info.outputPath("helper-role-narrow-dark.png"), fullPage: true });
  expect(
    errors.filter((message) => /useInsertionEffect|Maximum update depth/.test(message)),
  ).toEqual([]);
});
