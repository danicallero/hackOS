import type { Page, Route } from "@playwright/test";
import { expect, shellUser, test } from "./fixtures";

// H12
const response = {
  id: 1,
  application_id: 1,
  application_name: "Mentors",
  status: "review",
  submitted_at: "2026-10-01T10:00:00.000Z",
  can_delete_draft: false,
  closed: false,
};
const draft = {
  ...response,
  id: 2,
  application_id: 2,
  application_name: "Participants",
  status: "draft",
  submitted_at: null,
  can_delete_draft: true,
};
const form = (id: number, name: string) => ({
  id,
  name,
  granted_role_name: "Judge",
  close_at: "2027-02-01T10:00:00.000Z",
});

type Reply = Parameters<Route["fulfill"]>[0];

/** A path answered with null never answers. */
async function openMine(
  page: Page,
  language: "en" | "es",
  mine: Reply | null,
  forms: Reply | null,
) {
  const replies: Record<string, Reply | null> = {
    "/api/me": { json: { ...shellUser, language } },
    "/api/realtime/stream": { contentType: "text/event-stream", body: ": ready\n\n" },
    "/api/me/applications": mine,
    "/api/public/applications": forms,
  };
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript((chosen) => {
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
    localStorage.setItem("hackos-language", chosen);
  }, language);
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/me/public-profile") return route.fallback();
    const reply = pathname in replies ? replies[pathname] : { json: {} };
    if (reply) await route.fulfill(reply);
  });
  await page.goto("/my-applications");
}

type State = "ready" | "empty" | "error" | "loading";

for (const [state, width] of [
  ["ready", 1920],
  ["ready", 1280],
  ["ready", 390],
  ["empty", 1280],
  ["error", 1280],
  ["loading", 1280],
] as const satisfies ReadonlyArray<readonly [State, number]>) {
  test(`my applications while ${state} at ${width}px (H12)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const filled = state !== "empty";
    const mine =
      state === "error"
        ? { status: 503, json: { error: "unavailable", message: "down" } }
        : { json: { responses: filled ? [draft, response] : [] } };
    const applications = filled ? [form(2, "Participants"), form(3, "Judges"), form(4, "TV")] : [];
    const forms = { json: { applications, closed: [] } };
    if (state === "loading") await openMine(page, "en", null, null);
    else await openMine(page, "en", mine, forms);
    if (state !== "loading")
      await expect(page.getByRole("heading", { name: "Open applications" })).toBeVisible();
    const heads = page.locator("main [class*='border-b'][class*='pb-2']");
    await expect(heads).toHaveCount(2);
    const boxes = await heads.evaluateAll((all) =>
      all.map((head) => {
        const { top, bottom, left } = head.getBoundingClientRect();
        return { top, bottom, left };
      }),
    );
    if (width < 1280) {
      expect(boxes[1].left).toBe(boxes[0].left);
      expect(boxes[1].top).toBeGreaterThan(boxes[0].bottom);
      return;
    }
    expect(boxes[1].top).toBeCloseTo(boxes[0].top, 0);
    expect(boxes[1].bottom).toBeCloseTo(boxes[0].bottom, 0);
    expect(boxes[1].left).toBeGreaterThan(boxes[0].left);
    if (state !== "ready") return;
    await expect(page.getByRole("link", { name: /^Apply now ?: Judges$/ })).toBeVisible();
    const lines = await page
      .locator("main [data-slot=row-list]")
      .evaluateAll((lists) =>
        lists.map((list) => [...list.children].map((row) => row.getBoundingClientRect().bottom)),
      );
    for (const [index, bottom] of lines[0].entries())
      expect(Math.abs(bottom - lines[1][index]), `row ${index}`).toBeLessThanOrEqual(1);
  });
}

test("a long button goes under the name on a phone (H11)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const full = { ...form(3, "Photography team"), waitlist_enabled: true };
  await openMine(page, "es", { json: { responses: [] } }, { json: { applications: [full] } });
  const name = await page.getByText("Photography team", { exact: true }).first().boundingBox();
  const button = await page.getByRole("link", { name: /^Apuntarme/ }).boundingBox();
  expect(name?.height).toBeLessThan(30);
  expect(button?.y).toBeGreaterThan((name?.y ?? 0) + (name?.height ?? 0));
});
