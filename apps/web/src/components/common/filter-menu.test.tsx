import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { getByRole, queryByRole } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setupReactRoot } from "@/test/react-root";
import { FilterMenu } from "./filter-menu";

const viewport = vi.hoisted(() => ({ mobile: false }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => viewport.mobile }));
vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    t: (key: string, params?: { name?: string; count?: number; field?: string }) =>
      ({
        tableResultCount: `${params?.count} results`,
        filtersLabel: "Filters",
        back: "Back",
        clearFilters: "Clear filters",
        search: "Search",
        noMatches: "No matches",
        editScheduleFieldAria: `Edit ${params?.field}`,
      })[key] ?? `Remove ${params?.name}`,
  }),
}));

const UNIVERSITIES = [
  "UDC",
  "USC",
  "UVigo",
  "UPM",
  "UAM",
  "UPC",
  "UPV",
  "UGR",
  "Universidad de Oviedo",
];

function SearchableList() {
  const [value, setValue] = useState<string[]>([]);
  return (
    <FilterMenu
      filters={[
        {
          id: "university",
          label: "University",
          icon: UsersIcon,
          type: "multiple",
          value,
          onChange: setValue,
          options: UNIVERSITIES.map((name) => ({ value: name, label: name })),
        },
      ]}
    />
  );
}

function FilteredList({ initiallyFiltered = false }: { initiallyFiltered?: boolean }) {
  const [status, setStatus] = useState(initiallyFiltered ? "confirmed" : "all");
  const [audiences, setAudiences] = useState<string[]>(
    initiallyFiltered ? ["staff", "judges"] : [],
  );
  return (
    <FilterMenu
      filters={[
        {
          id: "status",
          label: "Status",
          icon: UsersIcon,
          type: "single",
          value: status,
          resetValue: "all",
          onChange: setStatus,
          options: [
            { value: "all", label: "Any status" },
            { value: "confirmed", label: "Confirmed" },
          ],
        },
        {
          id: "audience",
          label: "Audience",
          icon: UsersIcon,
          type: "multiple",
          value: audiences,
          onChange: setAudiences,
          options: [
            { value: "staff", label: "Staff" },
            { value: "judges", label: "Judges" },
          ],
        },
      ]}
    />
  );
}

describe("FilterMenu", () => {
  const dom = setupReactRoot();
  let user: ReturnType<typeof userEvent.setup>;

  beforeEach(() => {
    viewport.mobile = false;
    user = userEvent.setup();
  });

  it("opens a desktop submenu by keyboard and displays the chosen filter", async () => {
    act(() => dom.root.render(<FilteredList />));
    const trigger = getByRole(document.body, "button", { name: "Filters" });
    act(() => trigger.focus());
    await act(async () => user.keyboard("{Enter}{ArrowRight}"));
    expect(getByRole(document.body, "menuitemradio", { name: "Any status" })).toBeDefined();
    await act(async () => user.keyboard("{ArrowDown}{Enter}"));
    expect(getByRole(document.body, "button", { name: "Remove Status: Confirmed" })).toBeDefined();
    expect(queryByRole(document.body, "menu")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("searches a long option list, ranks prefix matches first and Enter picks the first", async () => {
    act(() => dom.root.render(<SearchableList />));
    await act(async () => user.click(getByRole(document.body, "button", { name: "Filters" })));
    await act(async () => user.click(getByRole(document.body, "menuitem", { name: "University" })));
    const search = getByRole(document.body, "searchbox");
    await act(async () => user.type(search, "uni"));
    const options = [...document.querySelectorAll('[role="menuitemcheckbox"]')].map(
      (item) => item.textContent,
    );
    expect(options).toEqual(
      ["Universidad de Oviedo", "UVigo"].filter((o) => o.toLowerCase().includes("uni")),
    );
    await act(async () => user.keyboard("{Enter}"));
    expect(
      getByRole(document.body, "menuitemcheckbox", { name: "Universidad de Oviedo" }).getAttribute(
        "aria-checked",
      ),
    ).toBe("true");
  });

  it("shows one chip per category: its name reopens the filter and its cross clears it", async () => {
    act(() => dom.root.render(<FilteredList initiallyFiltered />));
    expect(dom.container.querySelectorAll('[data-slot="filter-chip"]')).toHaveLength(2);
    await act(async () =>
      user.click(getByRole(document.body, "button", { name: "Edit Audience: Staff, Judges" })),
    );
    await act(async () =>
      user.click(getByRole(document.body, "menuitemcheckbox", { name: "Judges" })),
    );
    await act(async () => user.keyboard("{Escape}"));
    await act(async () =>
      user.click(getByRole(document.body, "button", { name: "Remove Audience: Staff" })),
    );
    expect(dom.container.querySelectorAll('[data-slot="filter-chip"]')).toHaveLength(1);
    expect(getByRole(document.body, "button", { name: "Remove Status: Confirmed" })).toBeDefined();
    expect(document.activeElement).toBe(getByRole(document.body, "button", { name: "Filters" }));
  });

  it("reads each option's match count with its name", async () => {
    act(() =>
      dom.root.render(
        <FilterMenu
          filters={[
            {
              id: "status",
              label: "Status",
              icon: UsersIcon,
              type: "multiple",
              value: [],
              onChange: () => {},
              options: [{ value: "pending", label: "Pending", count: 12 }],
            },
          ]}
        />,
      ),
    );
    await act(async () => user.click(getByRole(document.body, "button", { name: "Filters" })));
    await act(async () => user.click(getByRole(document.body, "menuitem", { name: "Status" })));
    expect(
      getByRole(document.body, "menuitemcheckbox", { name: /^Pending\s*, 12 results$/ }),
    ).toBeTruthy();
  });

  it("clears all categories together, including single and multiple selections", async () => {
    act(() => dom.root.render(<FilteredList initiallyFiltered />));
    await act(async () => user.click(getByRole(document.body, "button", { name: "Filters" })));
    await act(async () =>
      user.click(getByRole(document.body, "menuitem", { name: "Clear filters" })),
    );
    expect(dom.container.querySelectorAll('[data-slot="filter-chip"]')).toHaveLength(0);
    expect(getByRole(document.body, "button", { name: "Filters" })).toBeDefined();
  });

  it("keeps mobile multiple choices open and provides a focused route back to categories", async () => {
    viewport.mobile = true;
    act(() => dom.root.render(<FilteredList />));
    await act(async () => user.click(getByRole(document.body, "button", { name: "Filters" })));
    await act(async () => user.click(getByRole(document.body, "menuitem", { name: "Audience" })));
    expect(document.activeElement).toBe(getByRole(document.body, "menuitem", { name: "Back" }));
    await act(async () =>
      user.click(getByRole(document.body, "menuitemcheckbox", { name: "Staff" })),
    );
    await act(async () =>
      user.click(getByRole(document.body, "menuitemcheckbox", { name: "Judges" })),
    );
    expect(
      getByRole(document.body, "menuitemcheckbox", { name: "Staff" }).getAttribute("aria-checked"),
    ).toBe("true");
    expect(
      getByRole(document.body, "menuitemcheckbox", { name: "Judges" }).getAttribute("aria-checked"),
    ).toBe("true");
    await act(async () => user.click(getByRole(document.body, "menuitem", { name: "Back" })));
    expect(queryByRole(document.body, "menuitemcheckbox")).toBeNull();
    expect(document.activeElement).toBe(getByRole(document.body, "menuitem", { name: "Status" }));
    await act(async () => user.keyboard("{Escape}"));
    expect(
      getByRole(document.body, "button", { name: "Remove Audience: Staff, Judges" }),
    ).toBeDefined();
  });
});
