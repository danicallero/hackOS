import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { act } from "react";
import { expect, it, vi } from "vitest";
import { SidebarContext } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { setupReactRoot } from "@/test/react-root";
import { SidebarNavGroup } from "./sidebar-nav";

vi.mock("next/navigation", () => ({ usePathname: () => "/users" }));
vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    t: (key: string, params?: { count: number }) => (params ? `${params.count} unread` : key),
  }),
}));

const view = setupReactRoot();
const sidebar = {
  state: "expanded" as const,
  open: true,
  setOpen: () => {},
  isMobile: false,
  openMobile: false,
  setOpenMobile: () => {},
  toggleSidebar: () => {},
};

it("reads the unread count with its destination and marks the open page (H51, H55)", () => {
  const show = (count: number) =>
    act(() =>
      view.root.render(
        <SidebarContext.Provider value={sidebar}>
          <TooltipProvider>
            <SidebarNavGroup
              label="Personal"
              items={[
                { title: "home", href: "/event", icon: UsersIcon },
                { title: "users", href: "/users", icon: UsersIcon, activePaths: ["/certificates"] },
              ]}
              pathname="/certificates/settings"
              unread={{ href: "/event", count }}
              collapsed
              onCollapsedChange={() => {}}
            />
          </TooltipProvider>
        </SidebarContext.Provider>,
      ),
    );
  const links = () => [...view.container.querySelectorAll("a")];
  show(3);
  expect(links().map((link) => link.textContent)).toEqual(["home, 3 unread", "users"]);
  expect(links().map((link) => link.getAttribute("aria-current"))).toEqual([null, "page"]);
  show(0);
  expect(links()[0].textContent).toBe("home");
});
