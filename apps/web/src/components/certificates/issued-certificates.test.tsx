import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const issued = vi.hoisted(() => vi.fn());

vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    t: (key: string, values: Record<string, number> = {}) =>
      values.start === undefined ? key : `${values.start}-${values.end} of ${values.total}`,
    language: "en",
  }),
}));
vi.mock("@/lib/certificates", () => ({
  certificatesApi: {},
  certificateTypesApi: { issued },
}));
vi.mock("./issue-certificate-panel", () => ({ IssueCertificatePanel: () => null }));
vi.mock("@/components/common/modal", () => ({ Modal: () => null }));
vi.mock("@/components/common/page-section", () => ({
  PageSection: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
}));
vi.mock("@/components/common/list-toolbar", () => ({
  ListToolbar: ({
    search,
  }: {
    search: { value: string; onValueChange: (value: string) => void };
  }) => (
    <input
      aria-label="search"
      value={search.value}
      onChange={(event) => search.onValueChange(event.target.value)}
    />
  ),
}));
vi.mock("@/components/common/data-table", () => ({
  DataTable: ({ data }: { data: { id: number }[] }) => (
    <output>{data.map((c) => c.id).join(",")}</output>
  ),
}));

import { IssuedCertificates } from "./issued-certificates";

const rows = (from: number, count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: from + i }));

describe("IssuedCertificates server paging", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers();
    issued.mockReset();
    issued.mockImplementation(async (query: { offset: number; q?: string }) =>
      query.q
        ? { items: rows(900, 1), total: 1 }
        : { items: rows(query.offset + 1, 15), total: 40 },
    );
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  async function settle() {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
  }

  const click = async (label: string) => {
    const button = [...container.querySelectorAll("button")].find((b) => b.textContent === label);
    await act(async () => button?.click());
    await settle();
  };

  it("requests one page at a time and sends the debounced search from the first page", async () => {
    await act(async () => root.render(<IssuedCertificates header={() => null} />));
    await settle();
    expect(issued.mock.calls[0]?.[0]).toMatchObject({ limit: 15, offset: 0 });
    expect(container.textContent).toContain("1-15 of 40");

    await click("next");
    expect(issued.mock.calls.at(-1)?.[0]).toMatchObject({ offset: 15 });

    const input = container.querySelector("input") as HTMLInputElement;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      set?.call(input, " souto ");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const before = issued.mock.calls.length;
    await settle();
    expect(issued.mock.calls.length).toBeGreaterThan(before);
    expect(issued.mock.calls.at(-1)?.[0]).toMatchObject({ q: "souto", offset: 0 });
    // One page of results has nothing to page through (docs/design/ui-standard.md §3).
    expect(container.textContent).not.toContain("of 1");
  });
});
