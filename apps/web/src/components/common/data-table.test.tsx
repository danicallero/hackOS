import userEvent from "@testing-library/user-event";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PageLayout } from "@/components/common/page-layout";
import { ToolbarSortSlot } from "@/components/common/toolbar-sort-slot";
import {
  type Column,
  constantColumnIds,
  DataTable,
  emptyColumnIds,
  nextSort,
  sortRows,
} from "./data-table";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

// jsdom mounts no App Router, so useRouter() would throw on every render.
const routerPush = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: routerPush,
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
  }),
}));

vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    t: (key: string, values: Record<string, string | number> = {}) => {
      const copy: Record<string, string> = {
        searchTable: "Search table",
        clearSearch: "Clear search",
        filterPlaceholder: "Filter…",
        tableResultCount: "{count} results",
        sortBy: "Sort by {column}",
        noFilteredResults: "No results",
        clearFilters: "Clear filters",
        nothingToShow: "Nothing to show",
        tablePagination: "Table pagination",
        rangeOfTotal: "{start}–{end} of {total}",
        previous: "Previous",
        next: "Next",
        selectAll: "Select all",
        selectRow: "Select row",
        selectRowNamed: "Select {name}",
        retry: "Retry",
        openRow: "Open row",
        sortOrder: "Sort",
        defaultOrder: "Default order",
        sortAscending: "Ascending",
        sortDescending: "Descending",
        sortByLevel: "Sort by {column} (key {level}, {direction})",
        sortAddHint: "Shift + click: add sort key",
      };
      return Object.entries(values).reduce(
        (text, [name, value]) => text.replace(`{${name}}`, String(value)),
        copy[key] ?? key,
      );
    },
  }),
}));

interface Row {
  id: string;
  name: string;
}

const columns: Column<Row>[] = [
  {
    id: "name",
    header: "Name",
    cell: (row) => row.name,
    sortValue: (row) => row.name,
  },
];

const rows: Row[] = [
  { id: "1", name: "Ada" },
  { id: "2", name: "Grace" },
];

describe("DataTable accessibility and interactions", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    routerPush.mockClear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    delete (HTMLTableCellElement.prototype as { clientWidth?: number }).clientWidth;
    delete (HTMLTableCellElement.prototype as { scrollWidth?: number }).scrollWidth;
  });

  function render(table: React.ReactNode) {
    act(() => root.render(table));
  }

  it("closes every page with the totals of its columns, aligned with them (H43)", () => {
    render(
      <DataTable
        label="People"
        empty={{ art: "list", title: "empty" }}
        columns={[
          { id: "name", header: "Name", cell: (row: Row) => row.name, footer: "Total" },
          { id: "id", header: "Id", cell: (row: Row) => row.id, footer: rows.length },
        ]}
        data={rows}
        getRowId={(row) => row.id}
        pageSize={1}
        selectable
        selectedIds={new Set()}
        onSelectionChange={vi.fn()}
        onRowClick={vi.fn()}
      />,
    );
    const totals = () =>
      [...container.querySelectorAll("tfoot td")].map((cell) => cell.textContent);
    expect(totals()).toEqual(["", "Total", String(rows.length)]);
    act(() =>
      [...container.querySelectorAll("button")].find((b) => b.textContent === "Next")?.click(),
    );
    expect(totals()).toEqual(["", "Total", String(rows.length)]);
  });

  it("marks the cells of an editable table and leaves Tab to a cell's own controls (H46)", async () => {
    const user = userEvent.setup();
    render(
      <DataTable
        label="People"
        empty={{ art: "list", title: "empty" }}
        grid="demo"
        columns={[
          {
            id: "name",
            header: "Name",
            editable: true,
            cell: (row: Row) => (
              <button type="button" data-demo-focusable="true">
                {row.name}
              </button>
            ),
          },
        ]}
        data={rows}
        getRowId={(row) => row.id}
        selectable
        selectedIds={new Set()}
        onSelectionChange={vi.fn()}
      />,
    );
    const [, first, second] = [...container.querySelectorAll<HTMLElement>('[role="checkbox"]')];
    act(() => first!.focus());
    await user.keyboard("{ArrowDown}");
    await vi.waitFor(() => expect(document.activeElement).toBe(second));
    await user.keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(document.activeElement?.textContent).toBe("Grace"));
    act(() => first!.focus());
    await user.tab();
    expect(document.activeElement?.textContent).toBe("Ada");
    expect(
      container.querySelector('[data-demo-column="name"]')?.getAttribute("data-demo-row"),
    ).toBe("1");
  });

  it("spaces the column after a right-aligned one (H46)", () => {
    render(
      <DataTable
        label="People"
        empty={{ art: "list", title: "empty" }}
        columns={[{ id: "score", header: "Score", align: "right", cell: () => 7 }, ...columns]}
        data={rows}
        getRowId={(row) => row.id}
      />,
    );
    const spaced = [...document.querySelectorAll("th.pl-6, td.pl-6")].map(
      (cell) => cell.textContent,
    );
    expect(spaced).toEqual(["Name", "Ada", "Grace"]);
  });

  it("keeps the chosen order when the parent recreates columns or data (H13)", async () => {
    const show = (data: Row[]) =>
      render(
        <DataTable
          label="People"
          empty={{ art: "list", title: "empty" }}
          columns={[...columns]}
          data={data}
          getRowId={(row) => row.id}
        />,
      );
    const names = () =>
      [...container.querySelectorAll("tbody tr")].map(
        (row) => row.querySelector("td")?.textContent,
      );
    show(rows);
    const sortButton = container.querySelector("th button") as HTMLButtonElement;
    await act(async () => sortButton.click());
    await act(async () => sortButton.click());
    expect(names()).toEqual(["Grace", "Ada"]);
    show([{ ...rows[0], name: "Zoe" }, rows[1]] as Row[]);
    expect(names()).toEqual(["Zoe", "Grace"]);
  });

  it("makes the first cell the row's real link, with no chevron column", async () => {
    render(
      <DataTable
        label="People"
        empty={{ art: "list", title: "empty" }}
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
        getRowHref={(row) => `/people/${row.id}`}
      />,
    );

    const link = container.querySelector<HTMLAnchorElement>("tbody tr td a");
    const row = link?.closest("tr");
    expect(link?.getAttribute("href")).toBe("/people/1");
    expect(link?.textContent).toBe("Ada");
    expect(container.querySelectorAll("thead th")).toHaveLength(1);
    expect(row?.querySelectorAll("td")).toHaveLength(1);
    expect(row?.getAttribute("role")).toBeNull();
    expect(row?.getAttribute("tabindex")).toBeNull();
    act(() => {
      link?.focus();
    });
    expect(document.activeElement).toBe(link);
    const activated = vi.fn();
    link?.addEventListener("click", (event) => {
      event.preventDefault();
      activated();
    });
    await act(async () => {
      await userEvent.keyboard("{Enter}");
    });
    expect(activated).toHaveBeenCalledOnce();
  });

  const presenceColumns: Column<Row>[] = [
    {
      id: "name",
      header: "Name",
      cell: (row) => (
        <div>
          <span className="presence">
            <span className="sr-only">On site</span>
          </span>
          <p>{row.name}</p>
          <p>mentor</p>
        </div>
      ),
    },
  ];

  it("does not treat screen-reader-only text as truncated (H63)", () => {
    const widths = (wide: number) => ({
      configurable: true,
      get(this: HTMLElement) {
        return this.matches(".sr-only, .presence") ? wide : 0;
      },
    });
    Object.defineProperties(HTMLElement.prototype, {
      clientWidth: widths(1),
      scrollWidth: widths(60),
    });
    render(
      <DataTable
        label="People"
        empty={{ art: "list", title: "empty" }}
        columns={presenceColumns}
        data={rows}
        getRowId={(row) => row.id}
      />,
    );
    delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
    delete (HTMLElement.prototype as { scrollWidth?: number }).scrollWidth;

    expect(container.querySelector("tbody td")?.getAttribute("title")).toBeNull();
  });

  it("separates the visible lines of a truncated cell (H63)", () => {
    Object.defineProperties(HTMLTableCellElement.prototype, {
      clientWidth: { configurable: true, get: () => 20 },
      scrollWidth: { configurable: true, get: () => 120 },
    });
    render(
      <DataTable
        label="People"
        empty={{ art: "list", title: "empty" }}
        columns={presenceColumns}
        data={rows}
        getRowId={(row) => row.id}
      />,
    );

    expect(container.querySelector("tbody td")?.getAttribute("title")).toBe("Ada mentor");
  });

  it("reveals overflowing cell text on keyboard focus and touch", async () => {
    Object.defineProperties(HTMLTableCellElement.prototype, {
      clientWidth: { configurable: true, get: () => 20 },
      scrollWidth: { configurable: true, get: () => 120 },
    });
    render(
      <DataTable
        label="People"
        empty={{ art: "list", title: "empty" }}
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
      />,
    );

    const cell = container.querySelector<HTMLTableCellElement>("tbody td");
    expect(cell?.getAttribute("tabindex")).toBe("0");
    expect(cell?.getAttribute("aria-label")).toBeNull();
    expect(cell?.textContent).toBe("Ada");
    expect(cell?.getAttribute("title")).toBe("Ada");
    expect(cell?.isConnected).toBe(true);
    act(() => cell?.focus());
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe("Ada");
    const descriptionId = cell?.getAttribute("aria-describedby");
    expect(descriptionId).toBeTruthy();
    expect(document.getElementById(descriptionId ?? "")?.textContent).toBe("Ada");

    act(() => {
      cell?.blur();
      cell?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe("Ada");
  });

  it("opens the row from a cut cell and shows its text with the link's focus (H55)", async () => {
    Object.defineProperties(HTMLTableCellElement.prototype, {
      clientWidth: { configurable: true, get: () => 20 },
      scrollWidth: { configurable: true, get: () => 120 },
    });
    render(
      <DataTable
        label="People"
        empty={{ art: "list", title: "empty" }}
        columns={[...columns, { id: "id", header: "Id", cell: (row: Row) => `Badge ${row.id}` }]}
        data={rows}
        getRowId={(row) => row.id}
        getRowHref={(row) => `/people/${row.id}`}
      />,
    );
    const [first, second] = [...container.querySelectorAll<HTMLElement>("tbody td")];
    expect(second.getAttribute("title")).toBe("Badge 1");
    expect(container.querySelector("tbody td[tabindex]")).toBeNull();
    await act(async () => userEvent.click(second));
    expect(routerPush).toHaveBeenCalledExactlyOnceWith("/people/1");
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
    const link = first.querySelector("a");
    if (link) vi.spyOn(link, "matches").mockReturnValue(true);
    act(() => link?.focus());
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe("Ada");
  });

  it("navigates via the router when a row with an href is clicked", async () => {
    const onRowClick = vi.fn();
    render(
      <DataTable
        label="People"
        empty={{ art: "list", title: "empty" }}
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
        getRowHref={(row) => `/people/${row.id}`}
        onRowClick={onRowClick}
      />,
    );

    const cell = container.querySelectorAll("tbody tr")[1]?.querySelector("td");
    await act(async () => {
      await userEvent.click(cell as Element);
    });
    expect(routerPush).toHaveBeenCalledExactlyOnceWith("/people/2");
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it("renders an accessible mobile drill-down row when configured", () => {
    render(
      <DataTable
        label="People"
        empty={{ art: "list", title: "empty" }}
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
        getRowHref={(row) => `/people/${row.id}`}
        renderMobileRow={(row) => (
          <a href={`/people/${row.id}`} aria-label={`Open ${row.name}`}>
            {row.name}
          </a>
        )}
      />,
    );

    expect(container.querySelector("ul")?.textContent).toContain("Ada");
    expect(container.querySelector('ul a[href="/people/1"]')?.getAttribute("aria-label")).toBe(
      "Open Ada",
    );
    expect(container.querySelector("table")).not.toBeNull();
  });

  describe("single layout once the container is measured (#1486)", () => {
    const originalObserver = globalThis.ResizeObserver;
    const originalWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
    let width = 0;
    let notify: () => void = () => {};
    beforeEach(() => {
      Object.defineProperty(HTMLElement.prototype, "clientWidth", {
        configurable: true,
        get: () => width,
      });
      globalThis.ResizeObserver = class {
        constructor(cb: () => void) {
          notify = cb;
        }
        observe() {}
        disconnect() {}
      } as unknown as typeof ResizeObserver;
    });
    afterEach(() => {
      globalThis.ResizeObserver = originalObserver;
      if (originalWidth) Object.defineProperty(HTMLElement.prototype, "clientWidth", originalWidth);
    });
    const mount = () =>
      render(
        <DataTable
          label="People"
          empty={{ art: "list", title: "empty" }}
          columns={columns}
          data={rows}
          getRowId={(row) => row.id}
          renderMobileRow={(row) => <span data-mobile-name>{row.name}</span>}
        />,
      );

    it("renders only the list on a narrow container", () => {
      width = 400;
      mount();
      expect(container.querySelector("table")).toBeNull();
      expect(container.querySelectorAll("[data-mobile-name]")).toHaveLength(rows.length);
    });

    it("renders only the table on a wide container", () => {
      width = 900;
      mount();
      expect(container.querySelector("table")).not.toBeNull();
      expect(container.querySelector("[data-mobile-name]")).toBeNull();
    });

    it("switches layout when the container is resized", async () => {
      width = 900;
      mount();
      width = 500;
      await act(async () => notify());
      expect(container.querySelector("table")).toBeNull();
      expect(container.querySelector("[data-mobile-name]")).not.toBeNull();
    });
  });

  it("gives a short list without a toolbar no order control (docs/ui-standard.md T1s)", () => {
    render(
      <DataTable
        label="People"
        empty={{ art: "list", title: "empty" }}
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
        renderMobileRow={(row) => <span>{row.name}</span>}
      />,
    );
    expect(container.querySelector('[aria-label="Sort"]')).toBeNull();
  });

  it("lets narrow lists reverse the shared sort without column headers", async () => {
    render(
      <PageLayout>
        <ToolbarSortSlot />
        <DataTable
          label="People"
          empty={{ art: "list", title: "empty" }}
          columns={columns}
          data={rows}
          getRowId={(row) => row.id}
          renderMobileRow={(row) => <span data-mobile-name>{row.name}</span>}
        />
      </PageLayout>,
    );
    const mobileNames = () =>
      [...container.querySelectorAll("[data-mobile-name]")].map((node) => node.textContent);
    expect(container.querySelector('[aria-label="Sort"]')).not.toBeNull();
    expect(container.querySelector('[aria-label="Ascending"]')).toBeNull();
    await act(async () => (container.querySelector("th button") as HTMLButtonElement).click());
    expect(mobileNames()).toEqual(["Ada", "Grace"]);
    await act(async () =>
      (container.querySelector('[aria-label="Ascending"]') as HTMLButtonElement).click(),
    );
    expect(mobileNames()).toEqual(["Grace", "Ada"]);
    expect(container.querySelector('[aria-label="Descending"]')).not.toBeNull();
  });

  it("falls back to onRowClick when the row has no href", async () => {
    const onRowClick = vi.fn();
    render(
      <DataTable
        label="People"
        empty={{ art: "list", title: "empty" }}
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
        onRowClick={onRowClick}
      />,
    );

    const cell = container.querySelector("tbody tr td");
    await act(async () => {
      await userEvent.click(cell as Element);
    });
    expect(onRowClick).toHaveBeenCalledExactlyOnceWith(rows[0]);
    expect(routerPush).not.toHaveBeenCalled();
  });

  it("uses a native Space-activated button and isolates nested controls", async () => {
    const activate = vi.fn();
    const nested = vi.fn();
    const select = vi.fn();
    render(
      <DataTable
        label="People"
        empty={{ art: "list", title: "empty" }}
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
        onRowClick={activate}
        selectable
        selectedIds={new Set()}
        onSelectionChange={select}
        rowActions={() => [
          { id: "more", label: "More", icon: null, inline: true, onSelect: nested },
        ]}
      />,
    );

    // The trailing row-actions column still names itself to screen readers (#1177).
    const headers = [...container.querySelectorAll("thead th")];
    expect(headers.at(-1)?.textContent).toBe("actionsColumn");
    const action = container.querySelector<HTMLButtonElement>("tbody tr td:nth-child(2) button");
    expect(action?.textContent).toBe("Ada");
    expect(action?.type).toBe("button");
    const nestedButton = [...container.querySelectorAll("button")].find(
      (button) => button.getAttribute("aria-label") === "More",
    );
    act(() => nestedButton?.click());
    expect(nested).toHaveBeenCalledOnce();
    expect(activate).not.toHaveBeenCalled();
    const checkboxes = container.querySelectorAll('[role="checkbox"]');
    act(() => (checkboxes[1] as HTMLElement | undefined)?.click());
    expect(select).toHaveBeenCalledOnce();
    expect(activate).not.toHaveBeenCalled();
    action?.focus();
    await act(async () => {
      await userEvent.keyboard(" ");
    });
    expect(activate).toHaveBeenCalledWith(rows[0]);
  });

  it("supports externally filtered zero states and their clear action", () => {
    const clear = vi.fn();
    render(
      <DataTable
        label="People"
        columns={columns}
        data={[]}
        getRowId={(row) => row.id}
        empty={{ art: "list", title: "No people yet" }}
        filteredEmpty={{ active: true, onClear: clear }}
      />,
    );

    expect(container.textContent).toContain("No results");
    expect(container.textContent).not.toContain("No people yet");
    const clearButton = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "Clear filters",
    );
    act(() => clearButton?.click());
    expect(clear).toHaveBeenCalledOnce();
  });

  it("keeps dataset-empty actions distinct from filtered-zero recovery", () => {
    const create = vi.fn();
    render(
      <DataTable
        label="People"
        columns={columns}
        data={[]}
        getRowId={(row) => row.id}
        empty={{
          art: "list",
          title: "No people yet",
          action: (
            <button type="button" onClick={create}>
              Create person
            </button>
          ),
        }}
      />,
    );

    expect(container.textContent).toContain("No people yet");
    expect(container.textContent).not.toContain("No results");
    const createButton = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "Create person",
    );
    act(() => createButton?.click());
    expect(create).toHaveBeenCalledOnce();
  });

  it("updates sort direction and pagination announcements with the visible page", () => {
    render(
      <DataTable
        label="People"
        empty={{ art: "list", title: "empty" }}
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
        pageSize={1}
        selectable
        selectedIds={new Set(["1"])}
        onSelectionChange={() => undefined}
      />,
    );

    const header = container.querySelector('th[aria-sort="none"]');
    const sort = container.querySelector<HTMLButtonElement>('button[aria-label="Sort by Name"]');
    expect(header?.getAttribute("aria-sort")).toBe("none");
    act(() => sort?.click());
    expect(header?.getAttribute("aria-sort")).toBe("ascending");
    act(() => sort?.click());
    expect(header?.getAttribute("aria-sort")).toBe("descending");
    act(() => sort?.click());
    expect(header?.getAttribute("aria-sort")).toBe("none");
    expect(container.querySelector('nav[aria-label="Table pagination"]')?.textContent).toContain(
      "1–1 of 2",
    );
    const next = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "Next",
    );
    act(() => next?.click());
    expect(container.textContent).toContain("2–2 of 2");
    expect(container.textContent).toContain("Grace");
    expect(container.textContent).not.toContain("Ada");
  });

  it("names each checkbox, tints the selected row and marks a partial selection (H55)", () => {
    function SelectableTable() {
      const [selected, setSelected] = useState<Set<string>>(new Set());
      return (
        <DataTable
          label="People"
          empty={{ art: "list", title: "empty" }}
          columns={columns}
          data={rows}
          getRowId={(row) => row.id}
          rowName={(row) => row.name}
          selectable
          selectedIds={selected}
          onSelectionChange={setSelected}
        />
      );
    }

    render(<SelectableTable />);
    const boxes = [...container.querySelectorAll<HTMLElement>('[role="checkbox"]')];
    expect(boxes.map((box) => box.getAttribute("aria-label"))).toEqual([
      "Select all",
      "Select Ada",
      "Select Grace",
    ]);
    const states = () => boxes.map((box) => box.getAttribute("aria-checked"));
    const tinted = () =>
      [...container.querySelectorAll("tbody tr")].map((row) => row.getAttribute("data-state"));
    expect(states()).toEqual(["false", "false", "false"]);
    act(() => boxes[1].click());
    expect(states()).toEqual(["mixed", "true", "false"]);
    expect(tinted()).toEqual(["selected", null]);
    act(() => boxes[0].click());
    expect(states()).toEqual(["true", "true", "true"]);
    expect(container.querySelector('[role="status"]')).toBeNull();
  });

  it("keeps the selection menu beside Select all on phones, out of the toolbar (H13)", () => {
    const onSelectionChange = vi.fn();
    render(
      <PageLayout>
        <div data-toolbar="">
          <ToolbarSortSlot />
        </div>
        <DataTable
          label="People"
          empty={{ art: "list", title: "empty" }}
          columns={columns}
          data={rows}
          getRowId={(row) => row.id}
          selectable
          selectedIds={new Set()}
          onSelectionChange={onSelectionChange}
          selectionMenu={<button type="button">By score</button>}
          renderMobileRow={(row) => row.name}
        />
      </PageLayout>,
    );
    const header = container.querySelector('[data-slot="list-select-all"]');
    expect(header?.textContent).toBe("Select allBy score");
    expect(container.querySelector("[data-toolbar]")?.textContent).not.toContain("By score");
    const all = header?.querySelector('[role="checkbox"]') as HTMLButtonElement;
    act(() => all.click());
    expect(onSelectionChange).toHaveBeenCalledWith(new Set(rows.map((row) => row.id)));
  });

  it("names the table and its phone list (H55)", () => {
    render(
      <DataTable
        label="People"
        empty={{ art: "list", title: "empty" }}
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
        renderMobileRow={(row) => row.name}
      />,
    );
    expect(container.querySelector("table")?.getAttribute("aria-label")).toBe("People");
    expect(container.querySelector("ul")?.getAttribute("aria-label")).toBe("People");
  });

  describe("focus when the focused row leaves (H55)", () => {
    const people: Row[] = [...rows, { id: "3", name: "Katherine" }];
    const show = (data: Row[], props: { loading?: boolean; dialog?: boolean } = {}) =>
      render(
        <>
          <DataTable
            label="People"
            empty={{ art: "list", title: "empty", action: <button type="button">Invite</button> }}
            columns={columns}
            data={data}
            getRowId={(row) => row.id}
            getRowHref={(row) => `/people/${row.id}`}
            loading={props.loading}
            rowControl={{
              width: "w-20",
              cell: (row) => <button type="button">{`Remove ${row.name}`}</button>,
            }}
          />
          {props.dialog && (
            <div role="dialog">
              <button type="button">Close</button>
            </div>
          )}
        </>,
      );
    const button = (name: string) =>
      [...container.querySelectorAll("button")].find((item) => item.textContent === name)!;
    const focused = () => document.activeElement?.textContent;

    it("passes to the same control of the row that takes its place, or of the last one", () => {
      show(people);
      act(() => button("Remove Grace").focus());
      show([people[0], people[2]]);
      expect(focused()).toBe("Remove Katherine");
      show([people[0]]);
      expect(focused()).toBe("Remove Ada");
      show([]);
      expect(focused()).toBe("Invite");
    });

    it("waits for the list to load again", () => {
      show(people);
      act(() => button("Remove Ada").focus());
      show([], { loading: true });
      expect(document.activeElement).toBe(document.body);
      show(people.slice(1));
      expect(focused()).toBe("Remove Grace");
    });

    it("waits for the dialog that confirmed it to close", async () => {
      show(people);
      act(() => button("Remove Ada").focus());
      show(people, { dialog: true });
      act(() => button("Close").focus());
      show(people.slice(1), { dialog: true });
      expect(focused()).toBe("Close");
      show(people.slice(1));
      await vi.waitFor(() => expect(focused()).toBe("Remove Grace"));
    });

    it("leaves the focus alone when the person had moved on", () => {
      show(people);
      act(() => button("Remove Ada").focus());
      act(() => {
        document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
        button("Remove Ada").blur();
      });
      show(people.slice(1));
      expect(document.activeElement).toBe(document.body);
    });
  });

  it("keeps errors visible and offers a retry action", () => {
    const retry = vi.fn();
    render(
      <DataTable
        label="People"
        empty={{ art: "list", title: "empty" }}
        columns={columns}
        data={[]}
        getRowId={(row) => row.id}
        error={{ title: "Could not load people", cause: new Error(), onRetry: retry }}
      />,
    );

    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "Could not load people",
    );
    const retryButton = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "Retry",
    );
    act(() => retryButton?.click());
    expect(retry).toHaveBeenCalledOnce();
  });

  it("sorts by a tiebreaker added with Shift+click", () => {
    interface Graded {
      id: string;
      grade: number;
      published: string;
    }
    const graded: Graded[] = [
      { id: "late-8", grade: 8, published: "2026-11-03" },
      { id: "early-6", grade: 6, published: "2026-11-01" },
      { id: "early-8", grade: 8, published: "2026-11-01" },
      { id: "mid-8", grade: 8, published: "2026-11-02" },
    ];
    const gradedColumns: Column<Graded>[] = [
      { id: "grade", header: "Grade", cell: (r) => r.grade, sortValue: (r) => r.grade },
      {
        id: "published",
        header: "Published",
        cell: (r) => r.published,
        sortValue: (r) => r.published,
      },
    ];
    render(
      <DataTable
        label="People"
        empty={{ art: "list", title: "empty" }}
        columns={gradedColumns}
        data={graded}
        getRowId={(r) => r.id}
      />,
    );
    const column = (index: number) =>
      [...container.querySelectorAll("tbody tr")].map(
        (tr) => tr.querySelectorAll("td")[index]?.textContent,
      );
    const button = (name: string) =>
      [...container.querySelectorAll<HTMLButtonElement>("th button")].find((b) =>
        b.textContent?.startsWith(name),
      ) as HTMLButtonElement;
    const grade = button("Grade");
    act(() => grade.click());
    act(() => grade.click());
    act(() =>
      button("Published").dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true })),
    );
    expect(column(0)).toEqual(["8", "8", "8", "6"]);
    expect(column(1)).toEqual(["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-01"]);
    expect(button("Grade").getAttribute("aria-label")).toBe("Sort by Grade (key 1, Descending)");
    expect(button("Published").getAttribute("aria-label")).toBe(
      "Sort by Published (key 2, Ascending)",
    );
    expect(button("Grade")).toBe(grade);
    const headers = container.querySelectorAll("th");
    expect(headers[0]?.getAttribute("aria-sort")).toBe("descending");
    expect(headers[1]?.getAttribute("aria-sort")).toBe("none");
    act(() => button("Published").click());
    expect(button("Published").getAttribute("aria-label")).toBe("Sort by Published");
  });

  it("cycles additive sort keys without disturbing the others", () => {
    const base = [{ id: "a", dir: "desc" as const }];
    const added = nextSort(base, "b", true);
    expect(added).toEqual([
      { id: "a", dir: "desc" },
      { id: "b", dir: "asc" },
    ]);
    const flipped = nextSort(added, "b", true);
    expect(flipped[1]).toEqual({ id: "b", dir: "desc" });
    expect(nextSort(flipped, "b", true)).toEqual(base);
    expect(nextSort(flipped, "a", false)).toEqual([{ id: "a", dir: "asc" }]);
    expect(nextSort(base, "a", false)).toEqual([]);
    expect(sortRows([{ v: 1 }, { v: 2 }], [{ id: "missing", dir: "asc" }], [])).toEqual([
      { v: 1 },
      { v: 2 },
    ]);
  });
});

describe("constantColumnIds (docs/ui-standard.md §3)", () => {
  type Person = {
    name: string;
    group: string;
    status: string;
    joined: number;
    note: string | null;
  };
  const people: Person[] = [
    { name: "Ada", group: "Sponsor", status: "Paused", joined: 1, note: null },
    { name: "Grace", group: "Sponsor", status: "Paused", joined: 2, note: null },
    { name: "Linus", group: "Sponsor", status: "Paused", joined: 3, note: "x" },
  ];
  const personColumns: Column<Person>[] = [
    { id: "name", header: "Name", cell: (p) => p.name, attribute: () => "same" },
    { id: "group", header: "Group", cell: (p) => p.group, attribute: (p) => p.group },
    { id: "status", header: "Status", cell: (p) => p.status, sortValue: (p) => p.status },
    { id: "joined", header: "Joined", cell: (p) => p.joined, attribute: (p) => p.joined },
    { id: "note", header: "Note", cell: (p) => p.note, attribute: (p) => p.note },
    { id: "free", header: "Free", cell: () => "same" },
  ];

  it("finds the attribute columns whose value repeats on every row", () => {
    expect([...constantColumnIds(personColumns, people)]).toEqual(["group"]);
  });

  it("treats an attribute blank on every row as constant", () => {
    expect([...constantColumnIds(personColumns, people.slice(0, 2))]).toEqual(["group", "note"]);
  });

  it("keeps a status shared by every row, since it is live data", () => {
    expect(constantColumnIds(personColumns, people).has("status")).toBe(false);
  });

  it("never hides the first column, a column it cannot read, or anything with one row", () => {
    expect(constantColumnIds(personColumns, people).has("name")).toBe(false);
    expect(constantColumnIds(personColumns, people).has("free")).toBe(false);
    expect(constantColumnIds(personColumns, people.slice(0, 1)).size).toBe(0);
  });

  it("drops the constant columns from the table only when asked", () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const headers = () => [...container.querySelectorAll("thead th")].map((th) => th.textContent);
    act(() =>
      root.render(
        <DataTable
          label="People"
          empty={{ art: "list", title: "empty" }}
          columns={personColumns}
          data={people}
          getRowId={(p) => p.name}
        />,
      ),
    );
    expect(headers()).toContain("Group");
    act(() =>
      root.render(
        <DataTable
          label="People"
          empty={{ art: "list", title: "empty" }}
          columns={personColumns}
          data={people}
          getRowId={(p) => p.name}
          hideConstantColumns
        />,
      ),
    );
    expect(headers()).not.toContain("Group");
    expect(headers()).toContain("Status");
    expect(headers()).toContain("Joined");
    act(() => root.unmount());
    container.remove();
  });
});

describe("emptyColumnIds (docs/ui-standard.md §3)", () => {
  type Repo = {
    name: string;
    commits?: number;
    prs: number | null;
    topics: string[];
    total: number;
  };
  const repos: Repo[] = [
    { name: "EcoRoute", prs: null, topics: [], total: 0 },
    { name: "SafeWalk", prs: null, topics: [], total: 0 },
  ];
  const repoColumns: Column<Repo>[] = [
    { id: "name", header: "Name", cell: () => null },
    { id: "commits", header: "Commits", cell: (r) => r.commits },
    { id: "prs", header: "Pull requests", cell: (r) => r.prs },
    { id: "topics", header: "Topics", cell: (r) => r.topics.map((topic) => topic) },
    { id: "total", header: "Total", cell: (r) => r.total },
    { id: "sum", header: "Sum", cell: () => null, footer: "0" },
    {
      id: "notes",
      header: "Notes",
      cell: () => <span className="block truncate">{""}</span>,
      attribute: () => "",
    },
  ];

  it("finds the columns blank on every row, by their attribute when the cell wraps it", () => {
    expect(emptyColumnIds(repoColumns, repos).has("total")).toBe(false);
    expect([...emptyColumnIds(repoColumns, repos)]).toEqual(["commits", "prs", "topics", "notes"]);
  });

  it("keeps a column as soon as one row has a value, and every column with no rows", () => {
    expect(
      emptyColumnIds(repoColumns, [...repos, { ...repos[0], commits: 3 }]).has("commits"),
    ).toBe(false);
    expect(emptyColumnIds(repoColumns, []).size).toBe(0);
  });

  it("drops the blank columns from the table without being asked", () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    act(() =>
      root.render(
        <DataTable
          label="People"
          empty={{ art: "list", title: "empty" }}
          columns={repoColumns}
          data={repos}
          getRowId={(r) => r.name}
        />,
      ),
    );
    const headers = [...container.querySelectorAll("thead th")].map((th) => th.textContent);
    expect(headers).not.toContain("Commits");
    expect(headers).not.toContain("Pull requests");
    expect(headers).toContain("Total");
    act(() => root.unmount());
    container.remove();
  });
});

describe("DataTable rows (docs/ui-standard.md §2, §3)", () => {
  function mount(table: React.ReactNode) {
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    act(() => root.render(table));
    return { container, unmount: () => act(() => root.unmount()) };
  }

  it("shows eight skeleton rows while loading", () => {
    const { container, unmount } = mount(
      <DataTable
        label="People"
        empty={{ art: "list", title: "empty" }}
        columns={columns}
        data={[]}
        getRowId={(row) => row.id}
        loading
        pageSize={50}
      />,
    );
    expect(container.querySelectorAll("tbody tr")).toHaveLength(8);
    unmount();
  });

  it("holds the pagination footer while rows load so they do not push the page down", () => {
    const { container, unmount } = mount(
      <DataTable
        label="People"
        empty={{ art: "list", title: "empty" }}
        columns={columns}
        data={[]}
        getRowId={(row) => row.id}
        loading
        pageSize={50}
      />,
    );
    const nav = container.querySelector("nav");
    expect(nav).not.toBeNull();
    expect(nav?.querySelectorAll('button:not([aria-disabled="true"])')).toHaveLength(0);
    unmount();
  });

  it("hides the row menu until the row is hovered or focused, except on touch", () => {
    const { container, unmount } = mount(
      <DataTable
        label="People"
        empty={{ art: "list", title: "empty" }}
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
        rowActions={() => [
          { id: "delete", label: "Delete", icon: null, destructive: true, onSelect: vi.fn() },
        ]}
      />,
    );
    const row = container.querySelector("tbody tr");
    const menu = row?.querySelector<HTMLButtonElement>("td:last-child button");
    expect(row?.className).toContain("group/row");
    expect(menu?.className).toContain("opacity-0");
    expect(menu?.className).toContain("group-hover/row:opacity-100");
    expect(menu?.className).toContain("group-focus-within/row:opacity-100");
    expect(menu?.className).toContain("pointer-coarse:opacity-100");
    unmount();
  });

  it("sizes rows at 40 px with a 13 px muted header", () => {
    const { container, unmount } = mount(
      <DataTable
        label="People"
        empty={{ art: "list", title: "empty" }}
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
      />,
    );
    expect(container.querySelector("tbody td")?.className).toContain("h-10");
    expect(container.querySelector("thead th")?.className).toContain("type-label");
    expect(container.querySelector("thead th")?.className).toContain("text-muted-foreground");
    unmount();
  });
});
