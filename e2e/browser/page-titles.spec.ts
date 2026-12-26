import { skipCardHandover } from "./card-handover";
import { expect, shellUser, test } from "./fixtures";

test("tab text follows the current authentication screen and back navigation", async ({ page }) => {
  for (const path of ["/login", "/signup", "/forgot-password"]) {
    await page.goto(path);
    const heading = page.getByRole("heading", { level: 1 });
    await expect(heading).toBeVisible();
    await expect(page).toHaveTitle(`${await heading.innerText()} | hackOS`);
    await expect(page.locator("title")).toHaveCount(1);
  }
  await page.goBack();
  await expect(page).toHaveURL(/\/signup/);
  await expect(page).toHaveTitle(
    `${await page.getByRole("heading", { level: 1 }).innerText()} | hackOS`,
  );
});

test("updates tab text during client-side navigation", async ({ page }) => {
  await skipCardHandover(page);
  await page.goto("/login");
  const original = await page.getByRole("heading", { level: 1 }).innerText();
  await expect(page).toHaveTitle(`${original} | hackOS`);
  // Streamed metadata owns the one <title>, so mutate only once it exists (#1479).
  await expect(page.locator("title")).toHaveCount(1);
  // H49/H55: metadata resolving after the client screen has mounted.
  await page.evaluate(() => {
    document.title = "hackOS — Hackathon management";
  });
  await expect(page).toHaveTitle(`${original} | hackOS`);
  await page.locator('a[href^="/signup"]').click();
  await expect(page).toHaveURL(/\/signup/);
  await expect(page).toHaveTitle(
    `${await page.getByRole("heading", { level: 1 }).innerText()} | hackOS`,
  );
  await page.goBack();
  await expect(page).toHaveURL(/\/login/);
  await expect(page).toHaveTitle(`${original} | hackOS`);
  await expect(page.locator("title")).toHaveCount(1);
});

// H48, H55: the browser collapses whitespace when document.title is read back.
test("a profile whose name has repeated spaces stays interactive", async ({ page }) => {
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    if (path === "/api/me") return route.fulfill({ json: shellUser });
    if (path === "/api/public/challenges") return route.fulfill({ json: { items: [] } });
    if (path === "/api/directory/42")
      return route.fulfill({
        json: {
          userId: 42,
          displayName: "Ana  Example",
          photoUrl: null,
          headline: null,
          bio: null,
          socials: [],
          projects: [],
          challenges: [],
          enterprises: [],
        },
      });
    return route.fulfill({ json: {} });
  });
  await page.goto("/people/42");
  await expect(page).toHaveTitle("Ana Example | hackOS");
  await page.evaluate(() => {
    document.title = "hackOS — Hackathon management";
  });
  await expect(page).toHaveTitle("Ana Example | hackOS");
  await page.locator("[data-back-link]").click();
  await expect(page).toHaveURL(/\/people$/);
});
