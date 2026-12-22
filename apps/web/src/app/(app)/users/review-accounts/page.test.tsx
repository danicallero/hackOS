import { getByRole } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { resetServerStateForTests } from "@/lib/server-state";
import ReviewAccountsPage from "./page";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const session = vi.hoisted(() => ({ admin: true }));

vi.mock("@/hooks/use-nav-visibility", () => ({ useNavVisibility: () => () => true }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api: { get: vi.fn(), post: vi.fn() },
}));
vi.mock("@/lib/i18n", async (importOriginal) => {
  const locale = { t: (key: string) => key, language: "en" };
  return { ...(await importOriginal<typeof import("@/lib/i18n")>()), useLocale: () => locale };
});
vi.mock("@/lib/session", () => ({
  useCan: () => session.admin,
  useSessionContext: () => ({ status: "authenticated", me: { id: 1 } }),
}));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/users/review-accounts",
  useRouter: () => ({ push: vi.fn(), prefetch: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const get = vi.mocked(api.get);
const post = vi.mocked(api.post);
let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  session.admin = true;
  resetServerStateForTests();
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1200);
  get.mockResolvedValue({
    generation: 3,
    accounts: [
      {
        fixtureKey: "participant-accepted",
        kind: "participant",
        email: "review+1@example.test",
        active: true,
        lastAuthenticatedAt: null,
        lastAuthenticatedIp: null,
      },
    ],
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  get.mockReset();
  post.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("refuses anyone but an administrator without reading the accounts", async () => {
  session.admin = false;
  await act(async () => root.render(<ReviewAccountsPage />));
  expect(container.textContent).toContain("reviewFixturesDeniedDesc");
  expect(get).not.toHaveBeenCalled();
});

it("lists the accounts on the page and regenerates them after one confirmation", async () => {
  post.mockResolvedValue({
    generation: 4,
    accounts: [
      { fixtureKey: "participant-accepted", kind: "participant", email: "review+1@example.test" },
    ],
    staticDeletionPinConfigured: true,
  });
  await act(async () => root.render(<ReviewAccountsPage />));
  await act(async () => {});
  expect(container.textContent).toContain("participant-accepted");
  expect(container.textContent).toContain("review+1@example.test");

  const user = userEvent.setup();
  await act(async () =>
    user.click(getByRole(container, "button", { name: "reviewFixturesRegenerate" })),
  );
  const confirm = getByRole(document.body, "alertdialog");
  expect(confirm.textContent).toContain("reviewFixturesConfirmDescription");
  expect(post).not.toHaveBeenCalled();

  await act(async () =>
    user.click(getByRole(confirm, "button", { name: "reviewFixturesRegenerate" })),
  );
  expect(post).toHaveBeenCalledWith("/api/admin/review-fixtures/regenerate", {});
});
