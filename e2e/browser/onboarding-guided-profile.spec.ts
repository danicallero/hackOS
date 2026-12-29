import en from "../../packages/shared/locales/en/common.json" with { type: "json" };
import { expect, shellUser, test } from "./fixtures";

// H55, H61: one question per page, and only the last button shares the profile.
test("fills in the profile one page at a time and shares it only at the end", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("hackos-language", "en");
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  });
  let profile: Record<string, unknown> = {
    directoryVisible: false,
    showSurname: false,
    showPhoto: false,
    showProject: true,
    showGithub: true,
    showDiscord: false,
    socials: [],
    headline: null,
    bio: null,
    locationNote: null,
    shareCv: false,
    cv: null,
    consentedAt: null,
    preview: {
      userId: 1,
      displayName: "Shell O.",
      photoUrl: null,
      headline: null,
      bio: null,
      locationNote: null,
      cvUrl: null,
      socials: [],
      projects: [],
      challenges: [],
    },
  };
  const saves: Record<string, unknown>[] = [];
  let status = "pending";
  await page.route("**/api/**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/api/me") return route.fulfill({ json: shellUser });
    if (path === "/api/public/event")
      return route.fulfill({ json: { name: "HackUDC", timezone: "Europe/Madrid" } });
    if (path === "/api/realtime/stream")
      return route.fulfill({ contentType: "text/event-stream", body: ": connected\n\n" });
    if (path === "/api/me/github")
      return route.fulfill({ json: { configured: true, login: null } });
    if (path === "/api/me/helper-profile")
      return route.fulfill({ json: { eligible: false, published: false } });
    if (path === "/api/me/public-profile") {
      if (request.method() === "PUT") {
        const { completeOnboarding: _, ...body } = request.postDataJSON();
        saves.push(body);
        profile = { ...profile, ...body };
      }
      return route.fulfill({ json: profile });
    }
    if (path === "/api/me/onboarding/networking") status = "completed";
    if (path.startsWith("/api/me/onboarding"))
      return route.fulfill({
        json: {
          eventKey: "test",
          revision: 1,
          steps: [
            {
              step: "networking",
              status,
              required: false,
              decided: status !== "pending",
              actions: status === "pending" ? ["complete", "decline", "defer"] : [],
            },
            { step: "completion", status: "pending", required: false, actions: ["complete"] },
          ],
        },
      });
    return route.fulfill({ json: {} });
  });
  const title = (name: string) => page.getByRole("heading", { level: 1, name, exact: true });
  const card = page.getByRole("region", { name: en.sharePreviewTitle });

  await page.goto("/onboarding?step=networking");
  await expect(title(en.shareAskTitle)).toBeVisible();
  // Keyboard only: the arrow keys choose, and Enter goes on from the field.
  await page.getByRole("radio", { name: en.shareYes, exact: true }).focus();
  await page.keyboard.press("Space");
  await page.getByRole("button", { name: en.onboardingContinue, exact: true }).press("Enter");
  await expect(title(en.shareNameTitle)).toBeFocused();
  await expect(title(en.shareNameTitle)).toHaveAccessibleDescription(/1 of 4/);
  await page.getByRole("checkbox", { name: en.networkingShowSurname }).press("Space");
  await expect(card).toContainText("Shell Operator");
  await page.getByRole("button", { name: en.onboardingContinue, exact: true }).press("Enter");

  await expect(title(en.shareHeadlineTitle)).toBeFocused();
  await page.locator("form input").fill("Backend");
  await expect(card).toContainText("Backend");
  // The browser's own Back turns the page and keeps what was typed.
  await page.goBack();
  await expect(title(en.shareNameTitle)).toBeVisible();
  await page.goForward();
  await expect(page.locator("form input")).toHaveValue("Backend");
  await page.locator("form input").press("Enter");

  await expect(title(en.shareBioTitle)).toBeFocused();
  await page.locator("textarea").fill("I draw maps");
  await page.reload();
  await expect(title(en.shareBioTitle)).toBeVisible();
  await expect(page.locator("textarea")).toHaveValue("I draw maps");
  await page.getByRole("button", { name: en.onboardingContinue, exact: true }).click();
  await expect(title(en.shareLinkTitle)).toBeFocused();
  await page.getByRole("button", { name: en.skip, exact: true }).click();

  await expect(title(en.shareReadyTitle)).toBeFocused();
  await expect(page.getByText(en.shareFactContactsTitle)).toBeVisible();
  expect(saves.map((body) => body.directoryVisible)).toEqual([false, false, false]);
  await page.getByRole("button", { name: en.shareConfirm, exact: true }).click();
  await expect(title(en.shareReadyTitle)).toBeHidden();
  expect(saves).toHaveLength(4);
  expect(saves[3]).toMatchObject({
    directoryVisible: true,
    showSurname: true,
    headline: "Backend",
    bio: "I draw maps",
  });
});
