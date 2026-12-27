import { getByRole, getByText, queryByText } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { resetServerStateForTests } from "@/lib/server-state";
import TranslationsPage from "./page";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
const access = vi.hoisted(() => ({ allowed: true }));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/translations",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/session", () => ({
  useSessionContext: () => ({ canAny: () => access.allowed }),
}));
vi.mock("@/components/common/access-denied", () => ({ AccessDenied: () => "denied" }));
vi.mock("@/components/common/page-header", () => ({ PageHeader: () => null }));
vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    language: "es",
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key} ${Object.values(params).join(" ")}` : key,
  }),
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const item = (id: string, label: string, en: string) => ({
  type: "schedule",
  id,
  label,
  detectSource: true,
  completeLanguages: false,
  texts: [
    {
      field: "title",
      values: { es: label, gl: label, en },
      source: "es",
      missing: en ? [] : ["en"],
      outdated: [],
    },
  ],
});

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  resetServerStateForTests();
  access.allowed = true;
  api.post.mockReset().mockResolvedValue({ approved: 1 });
  api.get
    .mockReset()
    .mockImplementation(async (path: string) =>
      path.endsWith("availability")
        ? { available: false }
        : { items: [item("1", "Cena", ""), item("2", "Taller", "Workshop")] },
    );
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

it("lists only pending content and approves one by hand without a provider (H50)", async () => {
  await act(async () => root.render(<TranslationsPage />));
  const table = getByRole(container, "table");
  expect(getByText(table, "Cena")).toBeDefined();
  expect(queryByText(table, "Taller")).toBeNull();

  await act(async () => userEvent.click(getByText(table, "Cena")));
  const draft = getByRole(document.body, "textbox", { name: "titleLabel (englishTag)" });
  await act(async () => userEvent.type(draft, "Dinner"));
  await act(async () =>
    userEvent.click(
      getByRole(document.body, "button", { name: "approveTranslation titleLabel (englishTag)" }),
    ),
  );
  expect(api.post).toHaveBeenCalledWith("/api/translations/approve", {
    type: "schedule",
    id: "1",
    changes: [
      {
        field: "title",
        source: "es",
        sourceText: "Cena",
        target: "en",
        previousText: "",
        targetText: "Dinner",
      },
    ],
  });
});

it("points at an activity filed under the wrong language, never at a name (H50)", async () => {
  const complete = (id: string, es: string) => {
    const entry = item(id, es, "x");
    return { ...entry, texts: [{ ...entry.texts[0], values: { es, gl: "x", en: "x" } }] };
  };
  api.get.mockImplementation(async (path: string) =>
    path.endsWith("availability")
      ? { available: false }
      : { items: [complete("1", "Opening ceremony"), complete("2", "Kahoot")] },
  );
  await act(async () => root.render(<TranslationsPage />));
  const table = getByRole(container, "table");
  expect(queryByText(table, "Kahoot")).toBeNull();
  expect(getByText(table, "translationMisfiled spanishtag englishtag")).toBeDefined();
  expect(getByRole(table, "link", { name: /translationMisfiledEdit/ }).getAttribute("href")).toBe(
    "/schedule?edit=1",
  );
});

it("is closed to accounts that manage no content (H8)", async () => {
  access.allowed = false;
  await act(async () => root.render(<TranslationsPage />));
  expect(container.textContent).toBe("denied");
  expect(api.get).not.toHaveBeenCalledWith("/api/translations/content", expect.anything());
});
