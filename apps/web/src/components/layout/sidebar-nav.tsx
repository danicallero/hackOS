"use client";

import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import Link from "next/link";
import { Collapsible as CollapsiblePrimitive } from "radix-ui";
import { Dot } from "@/components/common/dot";
import { PlainButton } from "@/components/common/plain-button";
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { useLocale } from "@/lib/i18n";
import type { NavItem } from "@/lib/nav";

export type SidebarNavItem = Pick<NavItem, "title" | "navTitle" | "href" | "icon" | "activePaths">;

/** Only on the collapsed icon rail, where there is no label to anchor a dot to. */
function UnreadIconDot() {
  return (
    <Dot
      tone="danger"
      className="border-card animate-pop motion-reduce:animate-none absolute -top-0.5 -right-0.5 hidden size-2 border group-data-[collapsible=icon]:block"
    />
  );
}

/** Hidden on the collapsed rail, where the icon dot takes over. */
function UnreadLabelDot() {
  return (
    <Dot
      tone="danger"
      className="ml-auto animate-pop motion-reduce:animate-none size-2 group-data-[collapsible=icon]:hidden"
    />
  );
}

function matchesPath(pathname: string, href: string) {
  const path = href.split("?")[0] ?? href;
  return pathname === path || pathname.startsWith(`${path}/`);
}

function NavLink({
  item,
  unreadCount,
  active,
  onApproach,
}: {
  item: SidebarNavItem;
  unreadCount: number;
  active: boolean;
  onApproach?: (href: string) => void;
}) {
  const { t } = useLocale();
  const { isMobile, setOpenMobile } = useSidebar();
  const Icon = item.icon;

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        isActive={active}
        size="nav"
        tooltip={t(item.navTitle ?? item.title)}
      >
        <Link
          href={item.href}
          onPointerEnter={() => onApproach?.(item.href)}
          onFocus={() => onApproach?.(item.href)}
          onNavigate={() => {
            if (isMobile) setOpenMobile(false);
          }}
          aria-current={active ? "page" : undefined}
          className="flex h-full w-full items-center gap-2"
        >
          <span className="relative shrink-0 [&>svg]:size-4">
            <Icon />
            {unreadCount > 0 && <UnreadIconDot />}
          </span>
          <span>
            {t(item.navTitle ?? item.title)}
            {unreadCount > 0 && (
              <span className="sr-only">, {t("unreadCount", { count: unreadCount })}</span>
            )}
          </span>
          {unreadCount > 0 && <UnreadLabelDot />}
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

/** A group of destinations. The one holding the current page always stays open. */
export function SidebarNavGroup({
  label,
  items,
  pathname,
  unread,
  collapsed,
  onCollapsedChange,
  onApproach,
}: {
  label: string;
  items: readonly SidebarNavItem[];
  pathname: string;
  /** The destination that holds the unread messages, and how many. */
  unread?: { href: string; count: number };
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  /** The pointer or the focus reached a destination. */
  onApproach?: (href: string) => void;
}) {
  const { state: railState, isMobile } = useSidebar();
  const matchedLength = (item: SidebarNavItem) =>
    Math.max(
      0,
      ...[item.href, ...(item.activePaths ?? [])]
        .filter((path) => matchesPath(pathname, path))
        .map((path) => path.length),
    );
  const activeItem = items.reduce<SidebarNavItem | null>(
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
            className="group/label h-7 cursor-pointer px-2 hover:text-foreground disabled:cursor-default disabled:hover:text-muted-foreground group-data-[collapsible=icon]:sr-only"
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
        <CollapsiblePrimitive.Content className="overflow-hidden data-[state=closed]:animate-fold-close data-[state=open]:animate-fold-open motion-reduce:animate-none">
          <SidebarMenu className="gap-0">
            {items.map((item) => (
              <NavLink
                key={item.href}
                item={item}
                unreadCount={item.href === unread?.href ? unread.count : 0}
                active={item.href === activeItem?.href}
                onApproach={onApproach}
              />
            ))}
          </SidebarMenu>
        </CollapsiblePrimitive.Content>
      </SidebarGroup>
    </CollapsiblePrimitive.Root>
  );
}
