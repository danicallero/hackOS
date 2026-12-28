"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ComponentProps, useEffect, useState } from "react";
import { BrandMark } from "@/components/common/brand";
import { ShortcutKbd, ShortcutTooltip } from "@/components/common/shortcut-hint";
import { ThemeToggle } from "@/components/common/theme-toggle";
import { SidebarNavGroup } from "@/components/layout/sidebar-nav";
import { UserMenu } from "@/components/layout/user-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { useNavVisibility } from "@/hooks/use-nav-visibility";
import { useOwnCompanies } from "@/hooks/use-own-company-id";
import { useUnreadCount } from "@/hooks/use-unread-count";
import { useLocale } from "@/lib/i18n";
import { warmRoute } from "@/lib/list-resources";
import {
  isOwnCompanyMoved,
  PERSONAL_NAV,
  personalProjectsNavItem,
  projectsNavItem,
  readCollapsedGroups,
  WORKSPACES,
  withOwnCompany,
  writeCollapsedGroups,
} from "@/lib/nav";
import { useSessionContext } from "@/lib/session";
import { setCommandPaletteOpen } from "@/lib/shortcuts";

/** #1182 */
function QuickSearchButton() {
  const { t } = useLocale();
  const { state, isMobile, setOpenMobile } = useSidebar();
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <ShortcutTooltip
          shortcut="commandPalette"
          label={t("quickSearch")}
          side="right"
          hidden={state !== "collapsed" || isMobile}
        >
          <SidebarMenuButton
            variant="outline"
            className="text-muted-foreground"
            onClick={() => {
              // The palette is its own modal; the mobile sheet must not stay open beneath it.
              if (isMobile) setOpenMobile(false);
              setCommandPaletteOpen(true);
            }}
          >
            <MagnifyingGlassIcon aria-hidden="true" />
            <span>{t("quickSearch")}</span>
            <ShortcutKbd
              shortcut="commandPalette"
              aria-hidden="true"
              className="ml-auto group-data-[collapsible=icon]:hidden"
            />
          </SidebarMenuButton>
        </ShortcutTooltip>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

/** docs/design/ui-standard.md §1. H55: "al cambiar los permisos, sus pestañas cambian". */
export function AppSidebar() {
  const pathname = usePathname();
  const { t } = useLocale();
  const isVisible = useNavVisibility();
  const ownCompanies = useOwnCompanies();
  const { isMobile, setOpenMobile } = useSidebar();
  const unreadCount = useUnreadCount();
  const { me, can, canAny, isPureApplicant } = useSessionContext();
  const userId = me?.id ?? null;
  const managesProjects = canAny(CAPABILITIES.PROJECTS_READ, CAPABILITIES.PROJECTS_EDIT);
  const [collapsedGroups, setCollapsedGroups] = useState<string[]>([]);
  useEffect(() => setCollapsedGroups(readCollapsedGroups(userId)), [userId]);
  const groupProps = (id: string) => ({
    // Warm the destination list so the page paints from cache on arrival.
    onApproach: (href: string) => warmRoute(href, can),
    collapsed: collapsedGroups.includes(id),
    onCollapsedChange: (collapsed: boolean) => {
      const next = collapsed
        ? [...collapsedGroups, id]
        : collapsedGroups.filter((group) => group !== id);
      setCollapsedGroups(next);
      writeCollapsedGroups(userId, next);
    },
  });

  const personalItems = withOwnCompany(
    PERSONAL_NAV.filter(isVisible).map((item) => personalProjectsNavItem(item, isPureApplicant)),
    ownCompanies,
  );
  const visibleWorkspaces = WORKSPACES.map((workspace) => ({
    items: workspace.items
      .filter((item) => isVisible(item) && !isOwnCompanyMoved(item, ownCompanies))
      .map((item) => projectsNavItem(item, managesProjects)),
    workspace,
  })).filter(({ items }) => items.length > 0);

  return (
    <Sidebar variant="floating" collapsible="icon">
      {/* `contents` keeps the sidebar's flex layout while exposing it as a landmark (#1177). */}
      <nav aria-label={t("navigationPrimary")} className="contents">
        <SidebarHeader className="h-14 shrink-0 justify-center border-b px-3 group-data-[collapsible=icon]:px-2">
          <SidebarMenu className="flex-row items-center">
            <SidebarMenuItem className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
              <SidebarMenuButton
                asChild
                size="lg"
                tooltip="hackOS"
                className="flex-1 gap-3 px-1 hover:bg-transparent"
              >
                <Link
                  href="/event"
                  onNavigate={() => {
                    if (isMobile) setOpenMobile(false);
                  }}
                >
                  <BrandMark className="size-8 shrink-0 group-data-[collapsible=icon]:size-5" />
                  <span className="type-section-title group-data-[collapsible=icon]:hidden">
                    hackOS
                  </span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem className="ml-auto group-data-[collapsible=icon]:ml-0">
              <SidebarToggle unreadCount={unreadCount} />
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>

        <SidebarContent className="gap-4 px-2 py-3">
          <QuickSearchButton />
          <SidebarNavGroup
            label={t("navigationPersonal")}
            items={personalItems}
            pathname={pathname}
            unread={{ href: "/event", count: unreadCount }}
            {...groupProps("personal")}
          />
          {visibleWorkspaces.map(({ workspace, items }) => (
            <SidebarNavGroup
              key={workspace.id}
              label={t(workspace.label)}
              items={items}
              pathname={pathname}
              {...groupProps(workspace.id)}
            />
          ))}
        </SidebarContent>

        <SidebarFooter className="border-t border-border px-2 py-2">
          <div className="flex items-center gap-1">
            <UserMenu className="min-w-0" />
            <div className="ml-auto shrink-0 group-data-[collapsible=icon]:hidden">
              <ThemeToggle />
            </div>
          </div>
        </SidebarFooter>
      </nav>
      <SidebarRail />
    </Sidebar>
  );
}

/** #1182 */
function SidebarToggle(props: ComponentProps<typeof SidebarTrigger>) {
  const { t } = useLocale();
  return (
    <ShortcutTooltip shortcut="toggleSidebar" label={t("toggleSidebar")} side="right">
      <SidebarTrigger {...props} />
    </ShortcutTooltip>
  );
}

/** H50/H51: unread notifications stay discoverable on phones. */
export function NotificationSidebarTrigger({ className }: { className?: string }) {
  const unreadCount = useUnreadCount();

  return (
    <SidebarToggle className={className} variant="outline" size="icon" unreadCount={unreadCount} />
  );
}
