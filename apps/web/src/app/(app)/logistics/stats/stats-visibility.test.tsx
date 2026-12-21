import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StatsVisibility } from "./stats-visibility";

// H27: panel exceptions are edited beside the page, and removing a role is undoable.

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), delete: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api,
}));
const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast: toasts }));
const t = (key: string) => key;
vi.mock("@/lib/i18n", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/i18n")>()),
  useLocale: () => ({ t, language: "en" }),
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const scope = "application:1";
const rows = [
  { scope_key: scope, panel_key: "overview", role_id: 4, state: "allow" },
  { scope_key: scope, panel_key: "shirt-sizes", role_id: 4, state: "deny" },
];

let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  api.get.mockReset().mockResolvedValue({
    access: rows,
    roles: [
      { id: 4, name: "Mentor", position: 3, general_state: "inherit" },
      { id: 5, name: "Organiser", position: 1, general_state: "allow" },
    ],
    scopes: [{ key: scope, panelKeys: ["overview", "shirt-sizes"] }],
  });
  api.put.mockReset().mockResolvedValue({});
  api.delete.mockReset().mockResolvedValue({});
  toasts.success.mockReset();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root.render(<StatsVisibility scopeKey={scope} open onOpenChange={vi.fn()} />),
  );
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("StatsVisibility", () => {
  it("keeps the trailing slot on rows without Remove so statuses end at one edge", () => {
    const rows = [...document.querySelectorAll('[role="dialog"] div.min-h-12')];
    expect(rows).toHaveLength(2);
    const slots = rows.map((row) => row.lastElementChild);
    expect(slots.map((slot) => slot?.className)).toEqual([
      slots[0]?.className,
      slots[0]?.className,
    ]);
    expect(slots[0]?.querySelector("button")).not.toBeNull();
    expect(slots[1]?.querySelector("button")).toBeNull();
  });

  it("removes a role at once and puts its panel states back on Undo", async () => {
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Mentor");
    const remove = document.querySelector<HTMLButtonElement>('[aria-label="removeStatisticsRole"]');
    await act(async () => remove?.click());
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(api.delete).toHaveBeenCalledWith("/api/statistics/access/4", {
      query: { scope_key: scope },
    });
    expect(document.querySelector('[role="dialog"]')?.textContent).not.toContain("Mentor");

    const options = toasts.success.mock.calls[0][1];
    expect(options.position).toBe("bottom-center");
    const action = options.action;
    expect(action.label).toBe("undo");
    await act(async () => action.onClick());
    expect(api.put.mock.calls.map(([, body]) => body)).toEqual([
      { scope_key: scope, panel_key: "overview", role_id: 4, state: "allow" },
      { scope_key: scope, panel_key: "shirt-sizes", role_id: 4, state: "deny" },
    ]);
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Mentor");
  });
});
