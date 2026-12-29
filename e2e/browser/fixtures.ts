import {
  test as base,
  type ElementHandle,
  expect,
  type Locator,
  type Page,
} from "@playwright/test";
import webEn from "../../packages/shared/locales/en/web.json" with { type: "json" };
import { UI_TEST_IDS } from "../../packages/shared/src/ui-test-ids";
import { pinClock, restartClock } from "./clock";

/** H1-H5 */
export class SignInPage {
  readonly email: Locator;
  readonly password: Locator;
  readonly submit: Locator;
  readonly error: Locator;

  constructor(public readonly page: Page) {
    this.email = page.getByTestId(UI_TEST_IDS.auth.email);
    this.password = page.getByTestId(UI_TEST_IDS.auth.password);
    this.submit = page.getByTestId(UI_TEST_IDS.auth.submit);
    this.error = page.getByTestId(UI_TEST_IDS.auth.error);
  }

  async open() {
    // The app treats an API failure as unauthenticated, so no Postgres or seeded session is needed (H4).
    await this.page.route("**/api/me", (route) =>
      route.fulfill({
        body: JSON.stringify({ error: { code: "unauthenticated", message: "Not signed in" } }),
        contentType: "application/json",
        status: 401,
      }),
    );
    await this.page.goto("/login");
    await expect(this.email).toBeVisible();
    const cookieNotice = this.page.locator('aside[aria-labelledby="cookie-notice-title"]');
    if (await cookieNotice.isVisible()) await cookieNotice.locator("button").click();
  }
}

export const shellUser = {
  id: 1,
  email: "operator@example.com",
  emailVerified: true,
  name: "Shell",
  surname: "Operator",
  language: "en",
  capabilities: ["queue:operate"],
  visibleRoleName: "Staff",
  roles: [],
  isSponsorRep: false,
  hasEventAccess: true,
  hasProject: false,
  hasQueueItems: false,
  canCreateProject: false,
  profileLocked: false,
  hasStatisticsPanels: false,
  accountState: "active",
  removal: null,
};

type UiFixtures = {
  signIn: SignInPage;
};

export const test = base.extend<UiFixtures>({
  context: async ({ context }, use) => {
    restartClock();
    await pinClock(context);
    await use(context);
  },
  page: async ({ page }, use) => {
    // An attendee who finished onboarding; scenarios override this route, catch-alls call route.fallback().
    await page.route("**/api/me/public-profile", (route) =>
      route.fulfill({
        json: { onboardingCompletedAt: "2026-10-01T00:00:00.000Z", consentedAt: null },
      }),
    );
    await use(page);
  },
  signIn: async ({ page }, use) => {
    await use(new SignInPage(page));
  },
});

/**
 * Waits until nothing moves in the page, or in one element. A render can cancel an animation, which
 * rejects its `finished`, and start another. The ones that never end do not count.
 */
export async function motionEnds(target: Page | Locator | ElementHandle<Element>) {
  const isPage = "goto" in target;
  const element = isPage ? target.locator("html") : target;
  await (element as Locator).evaluate(async (node, subtree) => {
    const moving = () =>
      node
        .getAnimations({ subtree })
        .filter(
          ({ playState, effect }) =>
            playState === "running" && effect?.getComputedTiming().endTime !== Infinity,
        );
    for (let running = moving(); running.length > 0; running = moving()) {
      await Promise.allSettled(running.map(({ finished }) => finished));
    }
  }, isPage);
}

/**
 * dnd-kit announces a keyboard drag before it listens for arrows: it attaches that listener in a
 * timer. A timer set after the announcement runs after it.
 */
export async function keyboardDragReady(
  page: Page,
  announced = page.locator('[id^="DndLiveRegion"]').filter({ hasText: webEn.sortableLifted }),
) {
  await expect(announced).toBeAttached();
  await page.evaluate(() => new Promise<void>((resolve) => setTimeout(resolve)));
}

export { expect };
