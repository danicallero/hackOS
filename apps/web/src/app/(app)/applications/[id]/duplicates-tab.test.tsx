import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), refetch: vi.fn() }));

vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({ t: (key: string) => key, language: "en" }),
  pickText: (value: Record<string, string>) => value.en,
}));
vi.mock("@/lib/api", () => ({ api: { get: mocks.get, post: mocks.post } }));
vi.mock("@/lib/api-error-text", () => ({ apiErrorText: () => "error" }));
vi.mock("@/lib/session", () => ({ useCan: () => true }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn() }, showErrorToast: vi.fn() }));
vi.mock("@/components/applications/answers-export", () => ({
  fieldValueText: (_field: unknown, value: unknown) => String(value),
  loadLibraryNames: () => Promise.resolve({}),
}));
vi.mock("@/components/common/data-table", () => ({
  DataTable: ({
    data,
    onRowClick,
  }: {
    data: Array<{ first_response_id: number }>;
    onRowClick?: (row: unknown) => void;
  }) => (
    <div>
      {data.map((row) => (
        <button key={row.first_response_id} type="button" onClick={() => onRowClick?.(row)}>
          {`pair-${row.first_response_id}`}
        </button>
      ))}
    </div>
  ),
}));
vi.mock("@/hooks/use-live-query", () => ({
  useLiveQuery: () => ({
    data: {
      responses: [
        {
          id: 11,
          user_id: 1,
          name: "Sample One",
          email: "one@example.test",
          status: "review",
          submitted_at: "2026-01-01T10:00:00Z",
          dni: null,
          responses: { motivation: "First", travel_mode: "Train" },
        },
        {
          id: 12,
          user_id: 2,
          name: "Sample One",
          email: "one.alt@example.test",
          status: "review",
          submitted_at: "2026-01-02T10:00:00Z",
          dni: null,
          responses: { motivation: "Second" },
        },
      ],
      candidates: [
        {
          first_response_id: 11,
          second_response_id: 12,
          reasons: ["name"],
          name_similarity: 1,
          email_similarity: 0.9,
        },
      ],
      cases: [],
    },
    error: null,
    loading: false,
    refetch: mocks.refetch,
  }),
}));

import { DuplicatesTab } from "./duplicates-tab";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  mocks.post.mockReset().mockResolvedValue({});
  mocks.refetch.mockReset().mockResolvedValue(undefined);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function buttonNamed(name: string) {
  const match = [...document.querySelectorAll("button")].find(
    (element) => element.textContent?.trim() === name,
  );
  if (!match) throw new Error(`No button ${name}`);
  return match;
}

async function openComparison() {
  act(() =>
    root.render(
      <DuplicatesTab
        id={7}
        template={[
          {
            key: "motivation",
            label: { es: "Motivation", gl: "Motivation", en: "Motivation" },
            kind: "text",
            required: false,
          },
        ]}
        sections={[]}
      />,
    ),
  );
  await act(async () => buttonNamed("pair-11").click());
}

describe("DuplicatesTab comparison", () => {
  it("compares the pair in a side panel and confirms the proposal in place", async () => {
    await openComparison();

    const panel = document.querySelector('[role="dialog"]');
    expect(panel?.textContent).toContain("duplicateCompareTitle");
    expect(panel?.getAttribute("data-slot")).toBe("sheet-content");
    expect(panel?.textContent).toContain("Travel mode");
    expect(panel?.textContent).not.toContain("travel_mode");

    await act(async () => buttonNamed("duplicatePropose").click());

    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    const confirmation = document.querySelector('[data-slot="inline-confirm"][aria-label]');
    expect(confirmation?.getAttribute("aria-label")).toBe("duplicateProposeConfirmTitle");
    expect(document.activeElement?.textContent).toBe("cancel");
    // The confirmation takes the actions' cell so the footer keeps its height.
    const actions = buttonNamed("duplicateDismiss").parentElement;
    expect(actions?.hasAttribute("inert")).toBe(true);
    expect(actions?.parentElement).toBe(confirmation?.parentElement);
    expect(mocks.post).not.toHaveBeenCalled();

    const propose = [...(confirmation?.querySelectorAll("button") ?? [])].find(
      (button) => button.textContent === "duplicatePropose",
    );
    await act(async () => propose?.click());

    expect(mocks.post).toHaveBeenCalledWith(
      "/api/applications/7/duplicates/merges",
      {
        response_ids: [11, 12],
        field_sources: { motivation: 11, travel_mode: 11 },
        submitted_from_response_id: 11,
      },
      expect.objectContaining({ headers: expect.any(Object) }),
    );
    expect(mocks.refetch).toHaveBeenCalled();
  });

  it("returns to the panel actions when the confirmation is cancelled", async () => {
    await openComparison();
    await act(async () => buttonNamed("duplicatePropose").click());
    await act(async () => buttonNamed("cancel").click());

    expect(document.querySelector('[data-slot="inline-confirm"][aria-label]')).toBeNull();
    expect(document.querySelector('[data-slot="inline-confirm"]')?.hasAttribute("inert")).toBe(
      true,
    );
    expect(buttonNamed("duplicateDismiss")).toBeTruthy();
    expect(mocks.post).not.toHaveBeenCalled();
  });
});
