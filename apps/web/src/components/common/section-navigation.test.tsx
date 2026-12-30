import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { setupReactRoot } from "@/test/react-root";
import { HomeSectionHeader, ProjectsSectionHeader } from "./section-navigation";

const session = vi.hoisted(() => ({ manages: false, isSponsorRep: false }));
const address = vi.hoisted(() => ({ pathname: "/projects" }));
vi.mock("next/link", () => import("@/test/next-link-mock"));
vi.mock("next/navigation", () => ({ usePathname: () => address.pathname }));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock("@/lib/session", () => ({
  useSessionContext: () => ({
    status: "authenticated",
    isPureApplicant: false,
    canAny: () => session.manages,
    me: { isSponsorRep: session.isSponsorRep },
  }),
}));
vi.mock("@/hooks/use-unread-count", () => ({ useUnreadCount: () => 0 }));
vi.mock("@/components/common/page-header", () => ({
  PageHeader: ({
    nav,
    secondaryActions,
  }: {
    nav: React.ReactNode;
    secondaryActions?: React.ReactNode;
  }) => (
    <>
      {nav}
      {secondaryActions}
    </>
  ),
}));
vi.mock("@/components/common/underline-nav", () => ({
  UnderlineNav: ({ items }: { items: { href: string; label: string }[] }) => (
    <ul>
      {items.map((item) => (
        <li key={item.href} data-href={item.href}>
          {item.label}
        </li>
      ))}
    </ul>
  ),
}));

describe("Projects views (H17)", () => {
  const dom = setupReactRoot();

  it.each([
    ["staff", { manages: true, isSponsorRep: false }, "manageProjects"],
    ["a company's member", { manages: false, isSponsorRep: true }, "projectsFromMyChallenges"],
    ["anyone else", { manages: false, isSponsorRep: false }, undefined],
  ])("names the management view for %s", async (_who, state, label) => {
    Object.assign(session, state);
    await act(async () => dom.root.render(<ProjectsSectionHeader />));
    expect(dom.container.querySelector('[data-href="/projects"]')?.textContent).toBe(label);
  });
});

describe("Home header (H50, H51)", () => {
  const dom = setupReactRoot();

  it.each([
    ["/inbox", "/inbox/preferences"],
    ["/timetable", undefined],
  ])("on %s, the gear leads to %s", async (pathname, href) => {
    address.pathname = pathname;
    await act(async () => dom.root.render(<HomeSectionHeader />));
    const gear = dom.container.querySelector('a[aria-label="notificationSettings"]');
    expect(gear?.getAttribute("href")).toBe(href);
  });
});
