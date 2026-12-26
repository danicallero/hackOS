import type { StatisticsParticipantStatus } from "@hackos/shared/statistics";
import { findByRole, getByRole, queryByRole } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setupReactRoot } from "@/test/react-root";
import {
  type StatisticsFilterScope,
  StatisticsScopeFilterMenu,
} from "./statistics-scope-filter-menu";

const viewport = vi.hoisted(() => ({ mobile: false }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => viewport.mobile }));
vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    t: (key: string, params?: { name?: string }) =>
      ({
        filtersLabel: "Filters",
        applications: "Applications",
        rolesTitle: "Roles",
        back: "Back",
        selectAll: "Select all",
        clearFilters: "Clear filters",
        statisticsParticipantConfirmed: "Confirmed",
        statisticsParticipantAll: "All",
        statisticsAcceptedInternal: "Accepted (unsent)",
        statisticsAcceptedSent: "Sent",
      })[key] ?? `Remove ${params?.name}`,
  }),
}));

const scopes: StatisticsFilterScope[] = [
  { key: "application:1", kind: "application", name: "Participant application" },
  { key: "application:4", kind: "application", name: "Mentor application" },
  { key: "role:2", kind: "role", name: "Organizer" },
  { key: "role:3", kind: "role", name: "Volunteer" },
];

function FilterHarness() {
  const [selected, setSelected] = useState<string[]>(["application:1"]);
  const [statuses, setStatuses] = useState<Record<string, StatisticsParticipantStatus[]>>({
    "application:1": ["confirmed"],
  });
  return (
    <StatisticsScopeFilterMenu
      scopes={scopes}
      selectedScopeKeys={selected}
      participantStatusesByApplication={statuses}
      onScopeChange={setSelected}
      onParticipantStatusesChange={(key, next) =>
        setStatuses((current) => ({ ...current, [key]: next }))
      }
    />
  );
}

describe("StatisticsScopeFilterMenu", () => {
  const dom = setupReactRoot();
  let user: ReturnType<typeof userEvent.setup>;

  beforeEach(() => {
    viewport.mobile = false;
    user = userEvent.setup();
  });

  it("selects multiple participant statuses within an application submenu", async () => {
    act(() => dom.root.render(<FilterHarness />));
    const trigger = getByRole(document.body, "button", { name: "Filters" });
    act(() => trigger.focus());
    await act(async () => user.keyboard("{Enter}{ArrowLeft}"));
    const selectAllApplications = await findByRole(document.body, "menuitemcheckbox", {
      name: "Select all",
    });
    expect(selectAllApplications.getAttribute("aria-checked")).toBe("false");
    const applicationItem = await findByRole(document.body, "menuitem", {
      name: "Participant application",
    });
    act(() => applicationItem.focus());
    await act(async () => user.keyboard("{ArrowLeft}"));
    const allOption = getByRole(document.body, "menuitemradio", { name: "All" });
    await act(async () => user.click(allOption));
    expect(allOption.getAttribute("aria-checked")).toBe("true");
    await act(async () => user.click(getByRole(document.body, "menuitemradio", { name: "All" })));
    expect(
      getByRole(document.body, "menuitemradio", { name: "All" }).getAttribute("aria-checked"),
    ).toBe("true");
    await act(async () =>
      user.click(getByRole(document.body, "menuitemcheckbox", { name: "Accepted (unsent)" })),
    );
    await act(async () =>
      user.click(getByRole(document.body, "menuitemcheckbox", { name: "Sent" })),
    );
    await act(async () =>
      user.click(getByRole(document.body, "menuitemcheckbox", { name: "Confirmed" })),
    );
    await act(async () => user.keyboard("{Escape}{Escape}{Escape}"));

    expect(
      getByRole(document.body, "button", {
        name: "Remove Participant application: Accepted (unsent), Sent, Confirmed",
      }),
    ).toBeDefined();
  });

  it("selects all roles as a group and removes only that group", async () => {
    act(() => dom.root.render(<FilterHarness />));
    const trigger = getByRole(document.body, "button", { name: "Filters" });
    act(() => trigger.focus());
    await act(async () => user.keyboard("{Enter}"));
    const rolesItem = getByRole(document.body, "menuitem", { name: "Roles 0/2" });
    act(() => rolesItem.focus());
    await act(async () => user.keyboard("{ArrowLeft}"));
    await act(async () =>
      user.click(getByRole(document.body, "menuitemcheckbox", { name: "Select all" })),
    );
    await act(async () => user.keyboard("{Escape}{Escape}"));

    expect(getByRole(document.body, "button", { name: "Filters" })).toBeDefined();
    act(() => trigger.focus());
    await act(async () => user.keyboard("{Enter}"));
    const rolesItemAfterSelect = getByRole(document.body, "menuitem", { name: "Roles 2/2" });
    act(() => rolesItemAfterSelect.focus());
    await act(async () => user.keyboard("{ArrowLeft}"));
    await act(async () =>
      user.click(getByRole(document.body, "menuitemcheckbox", { name: "Select all" })),
    );
    await act(async () => user.keyboard("{Escape}{Escape}"));
    act(() => trigger.focus());
    await act(async () => user.keyboard("{Enter}"));
    expect(getByRole(document.body, "menuitem", { name: "Roles 0/2" })).toBeDefined();
    expect(getByRole(document.body, "menuitem", { name: /Applications\s*1/ })).toBeDefined();
  });

  it("uses a mobile back stack to select all response statuses", async () => {
    viewport.mobile = true;
    act(() => dom.root.render(<FilterHarness />));
    await act(async () => user.click(getByRole(document.body, "button", { name: "Filters" })));
    await act(async () =>
      user.click(getByRole(document.body, "menuitem", { name: /Applications\s*1/ })),
    );
    await act(async () =>
      user.click(getByRole(document.body, "menuitem", { name: /Participant application/ })),
    );
    expect(document.activeElement).toBe(getByRole(document.body, "menuitem", { name: "Back" }));
    await act(async () => user.click(getByRole(document.body, "menuitemradio", { name: "All" })));
    await act(async () => user.keyboard("{Escape}"));
    expect(
      getByRole(document.body, "button", {
        name: "Remove Participant application: All",
      }),
    ).toBeDefined();
    expect(queryByRole(document.body, "menuitemcheckbox", { name: "Confirmed" })).toBeNull();
  });
});
