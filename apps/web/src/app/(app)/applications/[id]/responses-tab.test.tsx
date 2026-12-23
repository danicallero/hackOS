import { act, type ComponentProps, useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({ t: (key: string) => key, language: "en" }),
  pickText: (value: Record<string, string>) => value.en,
}));
vi.mock("@/lib/api", () => ({
  api: { get: mocks.get, post: vi.fn() },
  apiDownload: vi.fn(),
  isNotFoundError: () => false,
  parseExportFailures: () => null,
}));
vi.mock("@/lib/api-error-text", () => ({ apiErrorText: () => "error", errorText: () => "error" }));
vi.mock("@/lib/session", () => ({
  useCan: () => true,
  useMe: () => ({ id: 1 }),
}));
vi.mock("@/lib/toast", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/hooks/use-food-intolerances", () => ({
  useFoodIntolerances: () => ({ intolerances: [] }),
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", () => ({
  default: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("./use-catalogue-names", () => ({ useCatalogueNames: () => ({}) }));
vi.mock("@/components/applications/review-modal", () => ({ ReviewModal: () => null }));
vi.mock("@/components/applications/application-export-panel", () => ({
  ApplicationExportPanel: ({ open }: { open: boolean }) => <i data-export-panel={open} />,
}));
vi.mock("@/components/common/data-table", () => ({
  DataTable: ({ data }: { data: { id: number }[] }) => <div data-testid="rows">{data.length}</div>,
}));
vi.mock("@/components/common/list-toolbar", () => ({
  SelectionStatus: () => null,
  useSelectionBarFocus: () => {},
  ListToolbar: ({
    search,
    actions,
  }: {
    actions?: React.ReactNode;
    search: { value: string; onValueChange: (value: string) => void; label: string };
  }) => (
    <>
      <input
        aria-label={search.label}
        value={search.value}
        onChange={(event) => search.onValueChange(event.target.value)}
      />
      {actions}
    </>
  ),
}));
vi.mock("@/hooks/use-live-query", () => ({
  useLiveQuery: (
    fetcher: (signal: AbortSignal) => Promise<unknown>,
    _scope: string,
    _events: string[],
    options: { enabled?: boolean; resourceKey: unknown[] },
  ) => {
    const [data, setData] = useState<unknown>(null);
    const key = JSON.stringify(options.resourceKey);
    // biome-ignore lint/correctness/useExhaustiveDependencies: the key identifies the resource.
    useEffect(() => {
      if (options.enabled === false) return;
      void fetcher(new AbortController().signal).then(setData);
    }, [key]);
    return { data, error: null, loading: data === null, stale: false, refetch: () => undefined };
  },
}));

import { useSharedResponseFilters } from "./response-filters";
import { ResponsesTab } from "./responses-tab";

const row = (id: number) => ({
  id,
  user_id: id,
  name: `Sample ${id}`,
  email: `sample${id}@example.test`,
  status: "review",
  responses: {},
  reviews: [],
  review_count: 0,
  avg_score: null,
  submitted_at: null,
});

function Harness({ template = [] }: Partial<ComponentProps<typeof ResponsesTab>>) {
  const shared = useSharedResponseFilters();
  return (
    <ResponsesTab
      id={7}
      template={template}
      sections={[]}
      askShirtSize={false}
      askFoodIntolerances={false}
      reviewHiddenFields={[]}
      onStandardViewSaved={() => undefined}
      workspace="review"
      shared={shared}
    />
  );
}

const paths = () => mocks.get.mock.calls.map(([path]) => path as string);
const listPaths = () =>
  paths().filter((path) => /responses\?/.test(path) && !/counts|ids/.test(path));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let container: HTMLDivElement;
let root: Root;

function typeInto(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

beforeEach(() => {
  vi.useFakeTimers();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  mocks.get.mockReset();
  mocks.get.mockImplementation(async (path: string) => {
    if (path.includes("/responses/counts")) {
      return {
        active_decision_wave: 1,
        total: 120,
        statuses: { review: 120 },
        waves: [],
        facets: {},
      };
    }
    return {
      responses: Array.from({ length: 50 }, (_, index) => row(index + 1)),
      active_decision_wave: 1,
      total: 120,
    };
  });
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

describe("ResponsesTab search (H13)", () => {
  it("sends the search to the server after the debounce and returns to the first page", async () => {
    await act(async () => root.render(<Harness />));
    await act(async () => undefined);
    expect(listPaths().at(-1)).toContain("offset=0");

    const next = [...container.querySelectorAll("button")].find((b) => b.textContent === "next");
    await act(async () => next?.click());
    await act(async () => undefined);
    expect(listPaths().at(-1)).toContain("offset=50");

    const before = listPaths().length;
    const input = container.querySelector("input") as HTMLInputElement;
    await act(async () => typeInto(input, "ana"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(listPaths()).toHaveLength(before);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    const search = listPaths().at(-1) as string;
    expect(search).toContain("search=ana");
    expect(search).toContain("offset=0");
    expect(
      paths()
        .filter((path) => path.includes("/counts"))
        .at(-1),
    ).toContain("search=ana");
  });
});

describe("ResponsesTab export (H13, H54)", () => {
  const exportButtons = () =>
    [...container.querySelectorAll("button")].filter(
      (button) =>
        button.textContent === "export" ||
        button.getAttribute("aria-label") === "exportMenuFilesGroup",
    );

  it("opens the data panel in one press and offers no menu without file questions", async () => {
    await act(async () => root.render(<Harness />));
    await act(async () => undefined);
    expect(exportButtons()).toHaveLength(1);
    await act(async () => exportButtons()[0]?.click());
    expect(container.querySelector("[data-export-panel=true]")).not.toBeNull();
  });

  it("keeps the file downloads behind the arrow", async () => {
    const template = [
      { key: "cv", kind: "file", label: { en: "CV" } },
    ] as unknown as ComponentProps<typeof ResponsesTab>["template"];
    await act(async () => root.render(<Harness template={template} />));
    await act(async () => undefined);
    expect(exportButtons()).toHaveLength(2);
  });
});
