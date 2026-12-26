import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";

const row = (id: number, entity_type: string, action: string, patch: object = {}) => ({
  id,
  actor_id: 1,
  actor_kind: "user",
  actor_name: "Ana",
  actor_surname: "Example",
  actor_email: null,
  source: "web",
  reason: null,
  ip: "203.0.113.9",
  user_agent: null,
  entity_type,
  action,
  entity_id: "1",
  before: null,
  after: null,
  created_at: new Date(Date.UTC(2026, 10, 9, 12, 60 - id)).toISOString(),
  ...patch,
});
const SENSITIVE = [
  row(1, "role", "remove_user", { subject_user_id: 22, before: { userId: 22 } }),
  row(2, "presence_export", "export"),
];
const LOG = [...SENSITIVE, row(3, "room", "pause")];
const names = {
  "user:22": { name: "Pau Example" },
  "role:1": { name: "Organizer" },
  "room:1": { name: "Lab 3" },
};

/** The API with three entries; `total` says how many the filters match. */
async function openLog(page: Page, { total, fails }: { total?: number; fails?: boolean } = {}) {
  const exported: Record<string, unknown>[] = [];
  await page.addInitScript(() => localStorage.setItem("hackos.cookie-notice.dismissed", "true"));
  await page.route("**/api/me", (route) =>
    route.fulfill({ json: { ...shellUser, capabilities: [CAPABILITIES.AUDIT_READ] } }),
  );
  await page.route("**/api/audit**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/audit/actions") return route.fulfill({ json: { items: [] } });
    const isExport = url.pathname === "/api/audit/export";
    const filters = isExport
      ? (route.request().postDataJSON() as Record<string, unknown>)
      : Object.fromEntries(url.searchParams);
    if (isExport) exported.push(filters);
    if (isExport && fails)
      return route.fulfill({ status: 500, json: { error: { code: "internal", message: "x" } } });
    const items = filters.search ? [] : filters.sensitive ? SENSITIVE : LOG;
    return route.fulfill({ json: { items, names, total: total ?? items.length } });
  });
  await page.goto("/audit");
  return exported;
}

const exportButton = (page: Page) =>
  page.locator("main").getByRole("button", { name: /^(Export|Exportar)$/ });

// H53
test("exports only what the filters leave, as the page reads it", async ({ page }) => {
  const exported = await openLog(page);
  await expect(page.locator("main")).toContainText("Lab 3");
  await page.getByRole("button", { name: /^(Filter|Filtrar|Filters|Filtros)/ }).click();
  await page.getByRole("menuitem", { name: /^(Show|Mostrar)$/ }).click();
  await page.getByRole("menuitemradio", { name: /Sensitive changes|Cambios delicados/ }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator("main")).not.toContainText("Lab 3");

  const download = page.waitForEvent("download");
  await exportButton(page).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^audit-\d{4}-\d{2}-\d{2}\.csv$/);
  const text = await readFile(await file.path(), "utf8");
  expect(text).toContain("Pau Example");
  expect(text).not.toContain("Lab 3");
  expect(text).not.toContain("203.0.113.9");
  expect(exported).toEqual([{ sensitive: "true" }]);
});

// H53
test("says when the file is cut, and when it failed", async ({ page }) => {
  await openLog(page, { total: 12_345 });
  await exportButton(page).click();
  await expect(page.getByText(/12[.,]345.*(Narrow|Acota)/).first()).toBeVisible();

  await page.unrouteAll();
  await openLog(page, { fails: true });
  await exportButton(page).click();
  await expect(
    page.getByText(/log could not be exported|podido exportar el registro/).first(),
  ).toBeVisible();
  await expect(exportButton(page)).toBeEnabled();
});
