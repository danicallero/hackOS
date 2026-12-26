import type { Page } from "@playwright/test";
import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { shellUser } from "./fixtures";

const event = {
  name: "Accessibility audit event",
  tagline: "A welcoming event for everyone",
  timezone: "Europe/Madrid",
  hackingStartsAt: null,
  hackingEndsAt: null,
  judgingStartsAt: null,
  judgingEndsAt: null,
  showStartCountdown: false,
};

const activity = {
  id: 1,
  title: "Inclusive design workshop",
  description: "Build usable interfaces together.",
  location: "Main hall",
  type: "workshop",
  startsAt: "2099-10-13T10:00:00Z",
  endsAt: "2099-10-13T11:00:00Z",
  visibility: "shown",
  publishAt: null,
  audiences: [],
  primaryLanguage: "en",
  titleI18n: {},
  descriptionI18n: {},
};

export async function auditFixture(page: Page, authenticated: boolean, theme: string) {
  await page.addInitScript((theme) => {
    localStorage.setItem("hackos-language", "en");
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
    localStorage.setItem("theme", theme);
  }, theme);
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    if (path === "/api/me") {
      return route.fulfill({
        status: authenticated ? 200 : 401,
        json: authenticated
          ? { ...shellUser, capabilities: [CAPABILITIES.ADMIN_ALL] }
          : { error: { code: "unauthenticated" } },
      });
    }
    if (path === "/api/public/event") return route.fulfill({ json: event });
    if (path === "/api/roles" || path === "/api/role-templates") return route.fulfill({ json: [] });
    if (path === "/api/users")
      return route.fulfill({
        json: {
          users: [
            {
              ...shellUser,
              id: 22,
              name: "Alex",
              surname: "Roster",
              email: "alex@example.com",
              foodIntolerances: [],
              createdAt: "2026-10-01T12:00:00Z",
            },
          ],
          total: 1,
        },
      });
    if (path === "/api/schedule" || path === "/api/public/activities")
      return route.fulfill({ json: { items: [activity] } });
    if (path === "/api/me/notification-preferences")
      return route.fulfill({
        json: {
          channels: ["in_app", "email", "push"],
          mandatoryCategories: ["queue"],
          emailOptInCategories: [],
          hasPushDevice: false,
          onboardingRequired: false,
          overrides: [{ category: "schedule:type:meal", channel: "in_app", enabled: true }],
        },
      });
    if (path === "/api/me/applications") return route.fulfill({ json: { responses: [] } });
    if (path === "/api/public/applications")
      return route.fulfill({
        json: {
          applications: [
            { id: 1, name: "Hacker application", granted_role_name: "Participant", close_at: null },
          ],
        },
      });
    return route.fulfill({ json: { items: [], total: 0, applications: [] } });
  });
}
