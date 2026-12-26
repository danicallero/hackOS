import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import type { RoleGrantRule, RoleSummary } from "@/lib/types";
import { setupReactRoot } from "@/test/react-root";
import { RoleList } from "./role-list";

const state = vi.hoisted(() => ({ rules: [] as unknown[] }));
vi.mock("@/hooks/use-server-resource", () => ({
  useServerResource: () => ({ data: state.rules }),
}));

vi.mock("@/lib/i18n", async () => {
  const { default: en } = await import("@hackos/shared/locales/en/web.json");
  const { default: common } = await import("@hackos/shared/locales/en/common.json");
  const texts: Record<string, string> = { ...common, ...en };
  const t = (key: string, values: Record<string, unknown> = {}) =>
    Object.entries(values).reduce(
      (text, [name, value]) => text.replace(`{${name}}`, String(value)),
      texts[key] ?? key,
    );
  return { useLocale: () => ({ t }) };
});

const dom = setupReactRoot();

const role = (id: number, name: string, capabilities: string[]): RoleSummary => ({
  id,
  name,
  position: id * 100,
  isVisible: true,
  eventAccess: true,
  isProtected: false,
  isSeeded: true,
  capabilities: capabilities.map((capability) => ({ capability, state: "allow" })),
  memberIds: [],
  deletedAt: null,
});

const gives = (overrides: Partial<RoleGrantRule>) => ({
  id: 1,
  roleId: 1,
  roleName: "Organizer",
  sourceRoleId: 2,
  action: "grant",
  enabled: true,
  enterpriseId: null,
  ...overrides,
});

const row = (name: string) =>
  [...dom.container.querySelectorAll("a")].find((link) => link.textContent?.startsWith(name))
    ?.textContent;

/** H8 */
describe("RoleList", () => {
  const roles = [
    role(1, "Organizer", ["users:read"]),
    role(2, "Judging Team", ["judge:panel", "queue:operate"]),
  ];

  const show = () =>
    act(async () =>
      dom.root.render(<RoleList roles={roles} users={new Map()} onReorder={() => {}} />),
    );

  it("says what each role can do and which role comes with it", async () => {
    state.rules = [gives({})];
    await show();
    expect(row("Judging Team")).toContain("Judge projects, run the queue");
    expect(row("Judging Team")).toContain("Also gives Organizer");
    expect(row("Organizer")).not.toContain("Also gives");
  });

  it("does not promise a role from a rule that is off, removes it or is for one company", async () => {
    state.rules = [
      gives({ enabled: false }),
      gives({ id: 2, action: "revoke" }),
      gives({ id: 3, enterpriseId: 9 }),
    ];
    await show();
    expect(dom.container.textContent).not.toContain("Also gives");
  });
});
