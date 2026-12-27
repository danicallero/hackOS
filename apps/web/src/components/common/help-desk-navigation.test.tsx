import { CAPABILITIES } from "@hackos/shared/capabilities";
import { getByRole, queryByRole } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HelpDeskSectionHeader } from "@/app/(app)/help-desk/section-header";

const env = vi.hoisted(() => ({
  caps: [] as string[],
  eligible: true,
  available: true,
  path: "/help-desk",
  search: "tab=claims",
}));
vi.mock("next/navigation", () => ({
  usePathname: () => env.path,
  useSearchParams: () => new URLSearchParams(env.search),
}));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/lib/session", () => ({
  useCan: (cap: string) => env.caps.includes(cap),
  useSessionContext: () => ({
    can: (cap: string) => env.caps.includes(cap),
    canAny: (...caps: string[]) => caps.some((cap) => env.caps.includes(cap)),
  }),
}));
vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    t: (key: string, values?: Record<string, unknown>) => (values ? `${key} ${values.count}` : key),
  }),
}));
vi.mock("@/hooks/use-own-helper-profile", () => ({
  useOwnHelperProfile: () => ({ data: { eligible: env.eligible } }),
}));
vi.mock("@/hooks/use-helpdesk-schedule", () => ({
  useHelpdeskSchedule: () => ({ data: null, closed: false }),
}));
vi.mock("@/app/(app)/help-desk/requests/request-help-action", () => ({
  RequestHelpAction: () => null,
}));
vi.mock("@/components/help-desk/shared", () => ({
  loadHelpers: vi.fn(),
  useHelpdesk: () => ({
    data: {
      helpers: [
        { availableNow: env.available, scheduledNow: false },
        { availableNow: false, scheduledNow: true },
      ],
    },
  }),
}));
let root: Root, container: HTMLDivElement;
beforeEach(() => {
  Object.assign(env, {
    caps: [
      CAPABILITIES.HELPDESK_REQUEST,
      CAPABILITIES.HELPDESK_OFFER,
      CAPABILITIES.HELPDESK_COVERAGE,
    ],
    eligible: true,
    available: true,
    path: "/help-desk",
    search: "tab=claims",
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});
it("shows helping, own requests and the team as one row of views (H63-H66)", async () => {
  await act(async () => root.render(<HelpDeskSectionHeader />));
  const current = () => container.querySelector('[aria-current="page"]')?.textContent;
  expect(getByRole(container, "link", { name: "helpDeskHelpView" }).getAttribute("href")).toBe(
    "/help-desk?tab=help",
  );
  expect(getByRole(container, "link", { name: "helpDeskRequests" }).getAttribute("href")).toBe(
    "/help-desk?tab=mine",
  );
  // The legacy `claims` alias still opens the helping view.
  expect(current()).toBe("helpDeskHelpView");
  expect(getByRole(container, "link", { name: "helpDeskHelpers" }).getAttribute("href")).toBe(
    "/help-desk/helpers",
  );
  env.path = "/help-desk/helpers";
  env.search = "";
  await act(async () => root.render(<HelpDeskSectionHeader />));
  expect(current()).toContain("helpDeskHelpers");
});
it("counts helpers on their view only when none is available (H65)", async () => {
  env.available = false;
  await act(async () => root.render(<HelpDeskSectionHeader />));
  expect(
    getByRole(container, "link", { name: "helpDeskHelpers helpDeskAvailableCount 0" }),
  ).toBeTruthy();
});
it("names the only request view plainly for someone who cannot help (H64)", async () => {
  env.caps = [CAPABILITIES.HELPDESK_REQUEST];
  env.eligible = false;
  await act(async () => root.render(<HelpDeskSectionHeader />));
  expect(queryByRole(container, "link", { name: "helpDeskHelpView" })).toBeNull();
  expect(
    getByRole(container, "link", { name: "helpDeskAllRequests" }).getAttribute("aria-current"),
  ).toBe("page");
});
it("offers opening hours only with the manage capability (H64)", async () => {
  await act(async () => root.render(<HelpDeskSectionHeader />));
  await act(async () =>
    userEvent.click(getByRole(container, "button", { name: "helpDeskOptions" })),
  );
  expect(queryByRole(document.body, "menuitem", { name: "helpDeskHours" })).toBeNull();
});
it("puts coverage and the eligible profile in the menu and respects combinations", async () => {
  await act(async () => root.render(<HelpDeskSectionHeader />));
  await act(async () =>
    userEvent.click(getByRole(container, "button", { name: "helpDeskOptions" })),
  );
  expect(
    getByRole(document.body, "menuitem", { name: "helpDeskCoverage" }).getAttribute("href"),
  ).toBe("/help-desk/coverage");
  expect(
    getByRole(document.body, "menuitem", { name: "helpDeskMySupportProfile" }).getAttribute("href"),
  ).toBe("/settings/profile?tab=mentoring");
  await act(async () => userEvent.keyboard("{Escape}"));
  env.caps = [CAPABILITIES.HELPDESK_REQUEST];
  env.eligible = false;
  await act(async () => root.render(<HelpDeskSectionHeader />));
  expect(queryByRole(container, "button", { name: "helpDeskOptions" })).toBeNull();
});
