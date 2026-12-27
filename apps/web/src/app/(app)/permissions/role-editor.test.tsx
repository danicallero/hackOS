import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import type { RoleSummary, UserListItem } from "@/lib/types";
import { RoleEditor } from "./role-editor";

// Stubbed because GrantRulesPanel fetches its own data.
vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn((path: string) =>
      Promise.resolve(path.startsWith("/api/enterprises") ? { enterprises: [] } : []),
    ),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
  ApiError: class ApiError extends Error {},
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

// jsdom has no ResizeObserver; radix-ui's internal size hook uses one.
class StubResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as typeof globalThis & { ResizeObserver: typeof ResizeObserver }).ResizeObserver =
  StubResizeObserver as unknown as typeof ResizeObserver;

let search = new URLSearchParams();
vi.mock("@/components/audit/audit-history", () => ({ AuditHistory: () => null }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => "/permissions",
  useSearchParams: () => search,
}));

// `t` must keep a stable identity, like the real memoized one: GrantRulesPanel's load effect
// depends on it and would otherwise loop.
const t = (key: string, values?: Record<string, string | number>) =>
  values ? Object.entries(values).reduce((s, [k, v]) => s.replace(`{${k}}`, String(v)), key) : key;
vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({ t }),
}));

const role: RoleSummary = {
  id: 1,
  name: "Judges",
  position: 100,
  isVisible: true,
  eventAccess: true,
  isProtected: false,
  isSeeded: false,
  capabilities: [{ capability: "users:read", state: "inherit" }],
  memberIds: [],
  deletedAt: null,
};

function buttonWithText(container: HTMLElement, text: string): HTMLButtonElement {
  const match = [...container.querySelectorAll("button")].find((b) => b.textContent === text);
  if (!match) throw new Error(`no button with text "${text}"`);
  return match;
}

function renderEditor(
  root: Root,
  overrides: Partial<React.ComponentProps<typeof RoleEditor>> = {},
) {
  act(() => {
    root.render(
      <RoleEditor
        role={role}
        roles={[role]}
        users={new Map()}
        onSaveDetails={vi.fn().mockResolvedValue(undefined)}
        onSaveCapabilities={vi.fn().mockResolvedValue(undefined)}
        onAddMember={vi.fn().mockResolvedValue(undefined)}
        onAddFromRole={vi.fn().mockResolvedValue(true)}
        onRemoveMember={vi.fn().mockResolvedValue(undefined)}
        onRemoveMembers={vi.fn().mockResolvedValue(undefined)}
        onDelete={vi.fn().mockResolvedValue(undefined)}
        searchUsers={vi.fn().mockResolvedValue([])}
        loadSeedDiff={vi.fn().mockRejectedValue(new Error("not seeded"))}
        onResetToDefault={vi.fn().mockResolvedValue(undefined)}
        {...overrides}
      />,
    );
  });
}

describe("RoleEditor record (T2)", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    HTMLElement.prototype.hasPointerCapture ??= () => false;
    HTMLElement.prototype.releasePointerCapture ??= () => undefined;
    HTMLElement.prototype.scrollIntoView ??= () => undefined;
    search = new URLSearchParams();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("titles the record and links its Permissions, Members and Rules views", () => {
    renderEditor(root);
    expect(container.querySelector("h1")?.textContent).toBe("Judges");
    const views = [...container.querySelectorAll("nav a")].map((a) => [
      a.textContent,
      a.getAttribute("href"),
      a.getAttribute("aria-current"),
    ]);
    expect(views).toEqual([
      ["capabilitiesLabel", "?tab=capabilities", "page"],
      ["membersTitle", "?tab=members", null],
      ["grantRulesTitle", "?tab=grantRules", null],
    ]);
    // H8
    expect(container.querySelector('[role="tablist"]')).toBeNull();
  });

  it("opens on Permissions and saves an edited capability", async () => {
    const onSaveCapabilities = vi.fn().mockResolvedValue(undefined);
    renderEditor(root, { onSaveCapabilities });
    const user = userEvent.setup();
    expect(container.textContent).toContain("capabilityDescriptionUsersRead");
    expect(container.textContent).not.toContain("users:read");
    expect(container.querySelector("[data-contextual-save-bar]")).toBeNull();
    const usersReadRow = [...container.querySelectorAll("p")].find(
      (p) => p.textContent === "capabilityDescriptionUsersRead",
    )?.parentElement?.parentElement as HTMLElement;
    await act(async () =>
      user.click(usersReadRow.querySelector('input[value="deny"]') as HTMLInputElement),
    );
    await act(async () => user.click(buttonWithText(container, "saveChanges")));
    expect(onSaveCapabilities.mock.calls[0][0]).toEqual(
      expect.arrayContaining([{ capability: "users:read", state: "deny" }]),
    );
  });

  it("shows the role's own grant rules in the Rules view", async () => {
    search = new URLSearchParams("tab=grantRules");
    renderEditor(root);
    await act(async () => {});
    expect(container.textContent).toContain("noGrantRulesYetTitle");
  });

  it("a legacy Display link lands on Permissions", () => {
    search = new URLSearchParams("tab=display");
    renderEditor(root);
    expect(container.textContent).toContain("capabilityDescriptionUsersRead");
  });

  it("edits event access in place from the property panel", async () => {
    const onSaveDetails = vi.fn().mockResolvedValue(undefined);
    renderEditor(root, { onSaveDetails });
    const user = userEvent.setup();
    const trigger = [...container.querySelectorAll("button")].find((b) =>
      b.getAttribute("aria-label")?.startsWith("eventAccessProperty"),
    );
    expect(trigger).toBeDefined();
    await act(async () => user.click(trigger as HTMLButtonElement));
    const no = [...document.querySelectorAll('[role="option"]')].find(
      (option) => option.textContent === "booleanNo",
    );
    await act(async () => user.click(no as HTMLElement));
    expect(onSaveDetails).toHaveBeenCalledWith({ eventAccess: false });
  });

  it("locks a protected role's properties", () => {
    renderEditor(root, { role: { ...role, isProtected: true } });
    expect(
      [...container.querySelectorAll("button")].some((b) =>
        b.getAttribute("aria-label")?.startsWith("eventAccessProperty"),
      ),
    ).toBe(false);
    expect(container.textContent).toContain("superadminLockedDesc");
  });
});

describe("RoleEditor members panel", () => {
  let container: HTMLDivElement;
  let root: Root;
  let onRemoveMember: (userId: number) => Promise<void>;
  let onRemoveMembers: (userIds: number[]) => Promise<void>;

  const roleWithMembers: RoleSummary = { ...role, memberIds: [10, 20, 30] };
  const users = new Map<number, UserListItem>([
    [10, makeUser(10, "Ada")],
    [20, makeUser(20, "Bea")],
    [30, makeUser(30, "Cid")],
  ]);

  function makeUser(id: number, name: string): UserListItem {
    return {
      id,
      email: `${name.toLowerCase()}@example.com`,
      emailVerified: true,
      name,
      surname: null,
      image: null,
      badgeId: null,
      visibleRoleName: null,
      language: "en",
      shirtSize: null,
      foodIntolerances: [],
      foodIntoleranceNotes: null,
      applicationStatus: null,
      confirmedSpot: false,
      isTestAccount: false,
      createdAt: "2026-01-01T00:00:00Z",
    };
  }

  beforeEach(() => {
    search = new URLSearchParams("tab=members");
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    onRemoveMember = vi.fn().mockResolvedValue(undefined);
    onRemoveMembers = vi.fn(async (userIds: number[]) => {
      await Promise.all(
        userIds.map((userId) => api.delete(`/api/roles/${roleWithMembers.id}/users/${userId}`)),
      );
    });

    act(() => {
      root.render(
        <RoleEditor
          role={roleWithMembers}
          roles={[roleWithMembers]}
          users={users}
          onSaveDetails={vi.fn().mockResolvedValue(undefined)}
          onSaveCapabilities={vi.fn().mockResolvedValue(undefined)}
          onAddMember={vi.fn().mockResolvedValue(undefined)}
          onAddFromRole={vi.fn()}
          onRemoveMember={onRemoveMember}
          onRemoveMembers={onRemoveMembers}
          onDelete={vi.fn().mockResolvedValue(undefined)}
          searchUsers={vi.fn().mockResolvedValue([])}
          loadSeedDiff={vi.fn().mockRejectedValue(new Error("not seeded"))}
          onResetToDefault={vi.fn().mockResolvedValue(undefined)}
        />,
      );
    });
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.mocked(api.delete).mockClear();
  });

  it("renders each member's name as a link to their profile", async () => {
    const link = [...container.querySelectorAll("a")].find((a) => a.textContent === "Ada");
    expect(link).toBeDefined();
    expect(link?.getAttribute("href")).toBe("/users/10");
  });

  it("selects everyone from the bar and clears it", async () => {
    const user = userEvent.setup();
    const checked = () => container.querySelectorAll('[role="checkbox"][data-state="checked"]');
    await act(async () => user.click(container.querySelector('[role="checkbox"]') as Element));
    await act(async () => user.click(buttonWithText(container, "selectAll")));
    expect(checked()).toHaveLength(3);
    await act(async () => user.click(buttonWithText(container, "clearSelection")));
    expect(checked()).toHaveLength(0);
  });

  it("selects 2 of 3 members and bulk-removes them, leaving the third", async () => {
    const user = userEvent.setup();
    const checkboxes = [...container.querySelectorAll('[role="checkbox"]')];
    await act(async () => user.click(checkboxes[0]));
    await act(async () => user.click(checkboxes[1]));

    await act(async () => user.click(buttonWithText(container, "removeRoleFromMembersOther")));

    expect(onRemoveMembers).toHaveBeenCalledTimes(1);
    expect(onRemoveMembers).toHaveBeenCalledWith([10, 20]);
    expect(api.delete).toHaveBeenCalledWith("/api/roles/1/users/10");
    expect(api.delete).toHaveBeenCalledWith("/api/roles/1/users/20");
    expect(api.delete).not.toHaveBeenCalledWith("/api/roles/1/users/30");

    // role.memberIds only changes when the parent re-syncs, which this fixture does not simulate.
    expect(container.textContent).toContain("Cid");
  });
});

describe("RoleEditor capabilities", () => {
  beforeEach(() => {
    search = new URLSearchParams();
  });

  it("lists what the role allows first and names the lower roles an inherit depends on", () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const editing: RoleSummary = {
      ...role,
      capabilities: [{ capability: "tv:control", state: "allow" }],
    };
    const lower: RoleSummary = {
      ...role,
      id: 2,
      name: "Volunteers",
      position: 50,
      capabilities: [{ capability: "users:read", state: "allow" }],
    };
    const higher: RoleSummary = { ...lower, id: 3, name: "Leads", position: 200 };

    act(() => {
      root.render(
        <RoleEditor
          role={editing}
          roles={[higher, editing, lower]}
          users={new Map()}
          onSaveDetails={vi.fn()}
          onSaveCapabilities={vi.fn()}
          onAddMember={vi.fn()}
          onAddFromRole={vi.fn()}
          onRemoveMember={vi.fn()}
          onRemoveMembers={vi.fn()}
          onDelete={vi.fn()}
          searchUsers={vi.fn()}
          loadSeedDiff={vi.fn()}
          onResetToDefault={vi.fn()}
        />,
      );
    });

    const text = container.textContent ?? "";
    expect(text.indexOf("capabilitiesAllowedByRole")).toBeLessThan(
      text.indexOf("capabilityDescriptionTvControl"),
    );
    expect(text.indexOf("capabilityDescriptionTvControl")).toBeLessThan(
      text.indexOf("helpDeskTitle"),
    );
    expect(text).toContain("capabilityDescriptionUsersReadcapabilityInheritedFrom");
    expect(text).not.toContain("Leads");

    act(() => root.unmount());
    container.remove();
  });
});

describe("deleting a role (H8)", () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    HTMLElement.prototype.hasPointerCapture ??= () => false;
    HTMLElement.prototype.scrollIntoView ??= () => undefined;
    search = new URLSearchParams();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  async function chooseDelete(changes: Partial<typeof role>) {
    const onDelete = vi.fn().mockResolvedValue(undefined);
    renderEditor(root, { role: { ...role, ...changes }, onDelete });
    const user = userEvent.setup();
    await act(async () =>
      user.click(container.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]')!),
    );
    await act(async () =>
      user.click(
        document.querySelector<HTMLElement>('[role="menuitem"][data-variant="destructive"]')!,
      ),
    );
    return onDelete;
  }

  it("runs at once when restoring brings everything back", async () => {
    const onDelete = await chooseDelete({ eventAccess: false, memberIds: [10] });
    expect(onDelete).toHaveBeenCalledOnce();
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it("asks first when members would lose their Wallet passes for good", async () => {
    const onDelete = await chooseDelete({ eventAccess: true, memberIds: [10] });
    expect(onDelete).not.toHaveBeenCalled();
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
  });
});
