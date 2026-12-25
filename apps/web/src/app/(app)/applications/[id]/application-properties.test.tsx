import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import type { ApplicationForm } from "@/lib/applications";
import { setupPropertyRows } from "@/test/property-rows";
import { ApplicationProperties } from "./application-properties";

vi.mock("@/hooks/use-roles", () => ({
  useRoles: () => ({
    roles: [
      { id: 1, name: "Hacker", isProtected: false },
      { id: 2, name: "Admin", isProtected: true },
    ],
    error: null,
    reload: vi.fn(),
  }),
}));
vi.mock("@/lib/i18n", () => ({
  LOCALE_CODES: { en: "en-GB" },
  useLocale: () => ({ t: (key: string) => key, language: "en" }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api", () => import("@/test/api-mock"));
const { dom, row, pick, write } = setupPropertyRows();

const form = {
  id: 1,
  name: "Participants",
  open_at: null,
  close_at: null,
  capacity: 100,
  confirmation_window_hours: 48,
  waitlist_enabled: false,
  ask_shirt_size: false,
  ask_food_intolerances: false,
  grants_role_ids: [1],
  has_confirmed_responses: false,
} as unknown as ApplicationForm;
const render = () =>
  act(async () =>
    dom.root.render(
      <ApplicationProperties form={form} onSaved={vi.fn().mockResolvedValue(undefined)} />,
    ),
  );

describe("what an application form lets you change (H11)", () => {
  it("sends only the field that changed", async () => {
    await render();
    await write("name", "Hackers");
    expect(api.patch).toHaveBeenLastCalledWith("/api/applications/1", { name: "Hackers" });
    await write("colQuota", "");
    expect(api.patch).toHaveBeenLastCalledWith("/api/applications/1", { capacity: null });
    await pick("waitlistSettingLabel", "booleanYes");
    expect(api.patch).toHaveBeenLastCalledWith("/api/applications/1", { waitlist_enabled: true });
  });

  it("keeps the required hours when they are left blank", async () => {
    await render();
    await write("confirmWindowLabel", "");
    expect(dom.container.textContent).toContain("fieldRequired");
    expect(api.patch).not.toHaveBeenCalled();
  });

  it("says what a blank date means", async () => {
    await render();
    expect(row("colOpens")?.textContent).toBe("openImmediately");
    expect(row("colCloses")?.textContent).toBe("neverCloses");
  });
});
