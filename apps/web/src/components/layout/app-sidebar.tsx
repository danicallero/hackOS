"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Collapsible as CollapsiblePrimitive } from "radix-ui";
import { type ComponentProps, useEffect, useState } from "react";
import { BrandMark } from "@/components/common/brand";
import { PlainButton } from "@/components/common/plain-button";
import { ShortcutKbd, ShortcutTooltip } from "@/components/common/shortcut-hint";
import { ThemeToggle } from "@/components/common/theme-toggle";
import { UserMenu } from "@/components/layout/user-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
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
  type NavItem,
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

/** Overlaid on the icon's top-right corner — only shown collapsed to the icon rail, where there's no label to anchor a dot to. */
function UnreadIconDot() {
  return (
    <span
      aria-hidden
      className="border-sidebar bg-destructive absolute -top-0.5 -right-0.5 hidden size-2 rounded-full border group-data-[collapsible=icon]:block"
    />
  );
}

/** Pushed to the end of the row next to the label — hidden once collapsed (the icon dot takes over then). */
function UnreadLabelDot() {
  return (
    <span
      aria-hidden
      className="bg-destructive ml-auto size-2 shrink-0 rounded-full group-data-[collapsible=icon]:hidden"
    />
  );
}

function matchesPath(pathname: string, href: string) {
  const path = href.split("?")[0] ?? href;
  return pathname === path || pathname.startsWith(`${path}/`);
}

function NavLink({
  item,
  showUnreadDot,
  isActive,
}: {
  item: NavItem;
  showUnreadDot: boolean;
  /** A workspace supplies its deepest matching route so only one leaf is selected. */
  isActive?: boolean;
}) {
  const pathname = usePathname();
  const { t } = useLocale();
  const { isMobile, setOpenMobile } = useSidebar();
  const { can } = useSessionContext();
  const active =
    isActive ??
    (matchesPath(pathname, item.href) ||
      item.activePaths?.some((path) => matchesPath(pathname, path)) ||
      false);
  const Icon = item.icon;

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        isActive={active}
        size="nav"
        tooltip={t(item.navTitle ?? item.title)}
        className="focus-visible:ring-inset"
      >
        <Link
          href={item.href}
          // Warm the destination list so the page paints from cache on arrival.
          onPointerEnter={() => warmRoute(item.href, can)}
          onFocus={() => warmRoute(item.href, can)}
          onNavigate={() => {
            if (isMobile) setOpenMobile(false);
          }}
          aria-current={active ? "page" : undefined}
          className="flex h-full w-full items-center gap-2"
        >
          <span className="relative shrink-0 [&>svg]:size-4">
            <Icon />
            {showUnreadDot && <UnreadIconDot />}
          </span>
          <span>{t(item.navTitle ?? item.title)}</span>
          {showUnreadDot && <UnreadLabelDot />}
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

/**
 * Opens quick search without the shortcut (#1182). Expanded, it shows the
 * shortcut inline; collapsed to the icon rail, its tooltip carries both.
 */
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

/**
 * A titled group of destinations: a quiet uppercase label over flat 32 px rows.
 * The label folds the group (chevron on hover); the group holding the current
 * page always stays open. The icon rail and the mobile sheet show every row.
 */
function NavGroup({
  label,
  items,
  pathname,
  unreadCount = 0,
  collapsed,
  onCollapsedChange,
}: {
  label: string;
  items: NavItem[];
  pathname: string;
  unreadCount?: number;
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
}) {
  const { state: railState, isMobile } = useSidebar();
  const matchedLength = (item: NavItem) =>
    Math.max(
      0,
      ...[item.href, ...(item.activePaths ?? [])]
        .filter((path) => matchesPath(pathname, path))
        .map((path) => path.length),
    );
  // The deepest matching route wins so only one row is selected.
  const activeItem = items.reduce<NavItem | null>(
    (closest, item) =>
      matchedLength(item) > (closest ? matchedLength(closest) : 0) ? item : closest,
    null,
  );
  const foldable = !activeItem && !isMobile && railState !== "collapsed";
  const open = !foldable || !collapsed;
  return (
    <CollapsiblePrimitive.Root
      open={open}
      onOpenChange={(next) => foldable && onCollapsedChange(!next)}
    >
      <SidebarGroup className="p-0">
        <CollapsiblePrimitive.Trigger asChild disabled={!foldable}>
          <SidebarGroupLabel
            asChild
            className="group/label h-7 cursor-pointer px-2 text-xs font-semibold tracking-[0.04em] text-muted-foreground uppercase hover:text-sidebar-foreground disabled:cursor-default disabled:hover:text-muted-foreground group-data-[collapsible=icon]:sr-only"
          >
            <PlainButton type="button" className="button-interaction">
              <span className="flex-1 text-left">{label}</span>
              {foldable && (
                <CaretRightIcon
                  aria-hidden
                  className={`size-3 transition-[opacity,transform] duration-(--motion-base) ease-(--ease-out) motion-reduce:transition-none ${open ? "rotate-90 opacity-0 group-hover/label:opacity-100 group-focus-visible/label:opacity-100" : ""}`}
                />
              )}
            </PlainButton>
          </SidebarGroupLabel>
        </CollapsiblePrimitive.Trigger>
        <CollapsiblePrimitive.Content className="overflow-hidden data-[state=closed]:animate-sidebar-group-collapse data-[state=open]:animate-sidebar-group-expand motion-reduce:animate-none">
          <SidebarMenu className="gap-0">
            {items.map((item) => (
              <NavLink
                key={item.href}
                item={item}
                showUnreadDot={item.href === "/event" && unreadCount > 0}
                isActive={item.href === activeItem?.href}
              />
            ))}
          </SidebarMenu>
        </CollapsiblePrimitive.Content>
      </SidebarGroup>
    </CollapsiblePrimitive.Root>
  );
}

/**
 * Operator-console-style left navigation (docs/ui-standard.md §1): a flat
 * 240 px rail with a stable personal area (`PERSONAL_NAV`) and additive,
 * capability-gated workspaces (`WORKSPACES`) from `lib/nav.ts` (H55: "al
 * cambiar los permisos, sus pestañas cambian"). Groups fold, and the folding
 * is remembered per account. Collapses to an icon rail where each item keeps
 * its label as a tooltip.
 */
export function AppSidebar() {
  const pathname = usePathname();
  const { t } = useLocale();
  const isVisible = useNavVisibility();
  const ownCompanies = useOwnCompanies();
  const { isMobile, setOpenMobile } = useSidebar();
  const unreadCount = useUnreadCount();
  const { me, canAny, isPureApplicant } = useSessionContext();
  const userId = me?.id ?? null;
  const managesProjects = canAny(CAPABILITIES.PROJECTS_READ, CAPABILITIES.PROJECTS_EDIT);
  const [collapsedGroups, setCollapsedGroups] = useState<string[]>([]);
  useEffect(() => setCollapsedGroups(readCollapsedGroups(userId)), [userId]);
  const groupProps = (id: string) => ({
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
                className="flex-1 gap-2.5 px-1 hover:bg-transparent"
              >
                <Link
                  href="/event"
                  onNavigate={() => {
                    if (isMobile) setOpenMobile(false);
                  }}
                >
                  <BrandMark className="size-8 shrink-0 group-data-[collapsible=icon]:size-5" />
                  <span className="text-lg font-semibold tracking-tight group-data-[collapsible=icon]:hidden">
                    hackOS
                  </span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem className="ml-auto group-data-[collapsible=icon]:ml-0">
              <SidebarToggle hasUnreadNotifications={unreadCount > 0} />
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>

        <SidebarContent className="gap-4 px-2 py-3">
          <QuickSearchButton />
          <NavGroup
            label={t("navigationPersonal")}
            items={personalItems}
            pathname={pathname}
            unreadCount={unreadCount}
            {...groupProps("personal")}
          />
          {visibleWorkspaces.map(({ workspace, items }) => (
            <NavGroup
              key={workspace.id}
              label={t(workspace.label)}
              items={items}
              pathname={pathname}
              {...groupProps(workspace.id)}
            />
          ))}
        </SidebarContent>

        <SidebarFooter className="border-t border-sidebar-border px-2 py-2">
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

/** The sidebar toggle with its ⌘B hint (#1182), in the rail header and the mobile shell. */
function SidebarToggle(props: ComponentProps<typeof SidebarTrigger>) {
  const { t } = useLocale();
  return (
    <ShortcutTooltip shortcut="toggleSidebar" label={t("toggleSidebar")} side="right">
      <SidebarTrigger {...props} />
    </ShortcutTooltip>
  );
}

/** Keeps H50/H51 unread notifications discoverable from the mobile shell control. */
export function NotificationSidebarTrigger({ className }: { className?: string }) {
  const unreadCount = useUnreadCount();

  // Same outline icon button as the page header actions beside it.
  return (
    <SidebarToggle
      className={className}
      variant="outline"
      size="icon"
      hasUnreadNotifications={unreadCount > 0}
    />
  );
}
