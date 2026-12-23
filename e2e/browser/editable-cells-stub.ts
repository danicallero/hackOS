import type { Locator, Page } from "@playwright/test";
import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser } from "./fixtures";

interface CellRow {
  id: number;
}

/** Serves one editable table and applies its edits, so a reload or an Undo sees what was saved. */
export async function openCells<Row extends CellRow>(
  page: Page,
  {
    url,
    list,
    item,
    rows,
  }: {
    url: string;
    list: { path: string; body: (rows: Row[]) => unknown };
    /** Matches the path of one row's PATCH and captures its id. */
    item: RegExp;
    rows: Row[];
  },
) {
  const saved = rows.map((row) => ({ ...row }));
  const patches: unknown[] = [];
  const server = { failing: false, patches };
  await page.addInitScript(() => {
    localStorage.setItem("hackos-language", "en");
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  });
  await page.route("**/api/**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const id = item.exec(path)?.[1];
    if (request.method() === "PATCH" && id) {
      const patch = request.postDataJSON();
      patches.push(patch);
      if (server.failing)
        return route.fulfill({ status: 500, json: { error: { code: "x", message: "x" } } });
      const row = saved.find((candidate) => String(candidate.id) === id);
      return route.fulfill({ json: Object.assign(row ?? {}, patch) });
    }
    if (path === "/api/me/public-profile") return route.fallback();
    if (path === "/api/realtime/stream")
      return route.fulfill({ contentType: "text/event-stream", body: ": ready\n\n" });
    if (path === "/api/me")
      return route.fulfill({
        json: { ...shellUser, capabilities: Object.values(CAPABILITIES) },
      });
    if (path === "/api/me/ui-prefs") return route.fulfill({ json: {} });
    if (path === list.path) return route.fulfill({ json: list.body(saved) });
    return route.fulfill({ json: { items: [], total: 0 } });
  });
  await page.goto(url);
  return server;
}

/** The message sits whole inside the window, under its field, and the row has not grown. */
export async function expectErrorAt(page: Page, field: Locator, text: string) {
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toHaveAccessibleDescription(text);
  const error = page.getByRole("alert").filter({ hasText: text });
  await expect(error).toBeInViewport({ ratio: 1 });
  const [box, message] = [await field.boundingBox(), await error.boundingBox()];
  expect(message?.y).toBeGreaterThanOrEqual((box?.y ?? 0) + (box?.height ?? 0) - 1);
  const covered = await error.evaluate((node) => {
    const { left, top, width, height } = node.getBoundingClientRect();
    const hit = document.elementFromPoint(left + width / 2, top + height / 2);
    return hit !== node && !node.contains(hit);
  });
  expect(covered).toBe(false);
}

/** A failed save keeps the draft, and leaving the page asks about it. */
export async function expectLeavingAsks(page: Page, field: Locator, draft: string) {
  await expect(field).toHaveValue(draft);
  await page.locator('a[href="/"], a[href="/home"], a[href="/users"]').first().click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button").first().click();
  await expect(field).toHaveValue(draft);
}

export const undoButton = (page: Page) => page.getByRole("button", { name: /^Undo/ });
