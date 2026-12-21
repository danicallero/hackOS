import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { resetServerStateForTests } from "@/lib/server-state";
import ProjectsPage from "./page";

// H46, H55: the projects table carries each project's evaluation for reviewers.

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api: { get: vi.fn() },
}));
vi.mock("@/components/common/section-navigation", () => ({
  ProjectsSectionHeader: ({ secondaryActions }: { secondaryActions?: React.ReactNode }) => (
    <header>{secondaryActions}</header>
  ),
}));
vi.mock("@/components/projects/create-project-panel", () => ({ CreateProjectPanel: () => null }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/i18n", async (importOriginal) => {
  const locale = { t: (key: string) => key, language: "en" };
  return { ...(await importOriginal<typeof import("@/lib/i18n")>()), useLocale: () => locale };
});

let capabilities: string[] = [];
vi.mock("@/lib/session", () => ({
  useSessionContext: () => ({
    can: (capability: string) => capabilities.includes(capability),
    canAny: (...list: string[]) => list.some((capability) => capabilities.includes(capability)),
    me: { isSponsorRep: false, isEnterpriseJudge: false },
  }),
}));
let search = "";
vi.mock("next/navigation", () => ({
  usePathname: () => "/projects",
  useRouter: () => ({ push: vi.fn(), prefetch: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(search),
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const get = vi.mocked(api.get);
let container: HTMLDivElement;
let root: Root;

const project = (id: number, evaluation?: object) => ({
  id,
  name: `Team ${id}`,
  description: null,
  members: [],
  submissionStatus: "submitted",
  template: [],
  challenges: [],
  responses: {},
  ...(evaluation ? { evaluation } : {}),
});
const reposCalls = () =>
  get.mock.calls
    .filter(([path]) => path === "/api/repos")
    .map(([, options]) => (options as { query: Record<string, unknown> }).query);

async function render() {
  await act(async () => root.render(<ProjectsPage />));
}

beforeEach(() => {
  resetServerStateForTests();
  search = "";
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  get.mockImplementation(async (path) =>
    path === "/api/repos"
      ? {
          repos: [
            project(1, {
              reviews: 2,
              submitted: 1,
              draft: 1,
              nota: 8.5,
              judges: ["Ada"],
              entryId: 42,
            }),
            project(2, {
              reviews: 0,
              submitted: 0,
              draft: 0,
              nota: null,
              judges: [],
              entryId: null,
            }),
          ],
          total: 2,
          counts: { draft: 0, submitted: 2 },
        }
      : path === "/api/projects/estimates"
        ? [{ challengeId: 7, title: "Challenge" }]
        : { teams: [] },
  );
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  get.mockReset();
  vi.unstubAllGlobals();
});

describe("projects table evaluation", () => {
  it("shows status, score and judges and opens the project for a reviewer", async () => {
    capabilities = ["projects:read", "queue:admin"];
    await render();
    const text = container.textContent ?? "";
    expect(text).toContain("scoreColumn: 8.5");
    expect(text).toContain("challengeReviewSubmitted");
    expect(text).toContain("challengeReviewNotStarted");
    expect(text).toContain("8.5");
    expect(text).toContain("Ada");
    const links = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(links).toContain("/projects/1");
    expect(links).not.toContain("/queue/reviews/42");
  });

  it("leaves evaluation out for a viewer without review access", async () => {
    capabilities = ["projects:read"];
    await render();
    expect(container.textContent).not.toContain("challengeReviewNotStarted");
    expect(container.textContent).toContain("githubCommits");
    expect(container.textContent).not.toContain("challengeReviewNotStarted");
  });

  it("applies a challenge deep link to the list request", async () => {
    capabilities = ["projects:read", "queue:admin"];
    search = "challenge=7";
    await render();
    expect(reposCalls()[0]).toMatchObject({ challengeId: 7 });
  });
});
