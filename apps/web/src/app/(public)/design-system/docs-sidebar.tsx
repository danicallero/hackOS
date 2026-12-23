"use client";

import { CalendarDotsIcon } from "@phosphor-icons/react/dist/csr/CalendarDots";
import { ClipboardTextIcon } from "@phosphor-icons/react/dist/csr/ClipboardText";
import { FolderSimpleIcon } from "@phosphor-icons/react/dist/csr/FolderSimple";
import { HouseIcon } from "@phosphor-icons/react/dist/csr/House";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { MegaphoneIcon } from "@phosphor-icons/react/dist/csr/Megaphone";
import { UserIcon } from "@phosphor-icons/react/dist/csr/User";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { type MouseEvent, useMemo, useState } from "react";
import { UserAvatar } from "@/components/common/user-avatar";
import { SidebarNavGroup, type SidebarNavItem } from "@/components/layout/sidebar-nav";
import {
  SidebarContent,
  SidebarContext,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Anatomy, type AnatomyPart } from "./doc-anatomy";
import { type ComponentDoc, Preview, prop, requiredProp } from "./doc-kit";
import { SAMPLE_PEOPLE } from "./samples";

const PERSONAL: readonly SidebarNavItem[] = [
  { title: "home", href: "/event", icon: HouseIcon },
  { title: "projects", href: "/my-project", icon: FolderSimpleIcon },
  { title: "myProfile", navTitle: "navProfile", href: "/settings/profile", icon: UserIcon },
];
const PARTICIPATION: readonly SidebarNavItem[] = [
  { title: "users", href: "/users", icon: UsersIcon },
  { title: "applications", href: "/applications", icon: ClipboardTextIcon },
];
const EVENT: readonly SidebarNavItem[] = [
  { title: "schedule", href: "/schedule", icon: CalendarDotsIcon },
  { title: "announcements", href: "/announcements", icon: MegaphoneIcon },
];
const VIEWS_AS_PLACES: readonly SidebarNavItem[] = [
  { title: "users", href: "/users", icon: UsersIcon },
  { title: "invitationManagement", href: "/users/invitations", icon: UsersIcon },
  { title: "certificates", href: "/users/certificates", icon: UsersIcon },
];

const UNREAD = { href: "/event", count: 3 };
const nothing = () => {};

/** The app's sidebar with fixed data: its links only move the mark inside the example. */
function SampleSidebar({
  start = "/users",
  iconsOnly = false,
  whole = true,
  work = PARTICIPATION,
  className,
}: {
  start?: string;
  iconsOnly?: boolean;
  /** With its brand, search and account. */
  whole?: boolean;
  work?: readonly SidebarNavItem[];
  className?: string;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(!iconsOnly);
  const [pathname, setPathname] = useState(start);
  const [folded, setFolded] = useState<readonly string[]>(["event"]);
  const context = useMemo(
    () => ({
      state: open ? ("expanded" as const) : ("collapsed" as const),
      open,
      setOpen,
      isMobile: false,
      openMobile: false,
      setOpenMobile: nothing,
      toggleSidebar: () => setOpen((current) => !current),
    }),
    [open],
  );
  const group = (id: string) => ({
    pathname,
    collapsed: folded.includes(id),
    onCollapsedChange: (collapsed: boolean) =>
      setFolded((current) => (collapsed ? [...current, id] : current.filter((it) => it !== id))),
  });
  const stay = (event: MouseEvent) => {
    const link = (event.target as Element).closest("a");
    if (!link) return;
    event.preventDefault();
    setPathname(new URL(link.href).pathname);
  };
  const [person] = SAMPLE_PEOPLE;
  return (
    <SidebarContext.Provider value={context}>
      <TooltipProvider>
        <div
          className={cn("group shrink-0", open ? "w-60" : "w-12.5", className)}
          data-state={context.state}
          data-collapsible={open ? "" : "icon"}
          data-variant="floating"
        >
          <nav
            aria-label={t("navigationPrimary")}
            onClickCapture={stay}
            className="flex flex-col rounded-frame border bg-card shadow-floating"
          >
            {whole && (
              <SidebarHeader
                data-part="brand"
                className="h-14 shrink-0 flex-row items-center border-b px-3 group-data-[collapsible=icon]:px-2"
              >
                <span className="type-section-title flex-1 px-1 group-data-[collapsible=icon]:hidden">
                  hackOS
                </span>
                <SidebarTrigger unreadCount={UNREAD.count} />
              </SidebarHeader>
            )}
            <SidebarContent className="gap-4 px-2 py-3">
              {whole && (
                <SidebarMenu data-part="search">
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      variant="outline"
                      tooltip={t("quickSearch")}
                      className="text-muted-foreground"
                    >
                      <MagnifyingGlassIcon aria-hidden="true" />
                      <span>{t("quickSearch")}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              )}
              {whole && (
                <div data-part="personal">
                  <SidebarNavGroup
                    label={t("navigationPersonal")}
                    items={PERSONAL}
                    unread={UNREAD}
                    {...group("personal")}
                  />
                </div>
              )}
              <div data-part="work">
                <SidebarNavGroup
                  label={t("workspaceParticipation")}
                  items={work}
                  {...group("participation")}
                />
              </div>
              <SidebarNavGroup label={t("workspaceEvent")} items={EVENT} {...group("event")} />
            </SidebarContent>
            {whole && (
              <SidebarFooter data-part="account" className="border-t px-2 py-2">
                <div className="flex h-control items-center gap-2 px-1 text-sm">
                  <UserAvatar
                    userId={person.id}
                    name={person.name}
                    image={null}
                    decorative
                    className="size-6"
                  />
                  <span className="truncate group-data-[collapsible=icon]:hidden">
                    {person.name}
                  </span>
                </div>
              </SidebarFooter>
            )}
          </nav>
        </div>
      </TooltipProvider>
    </SidebarContext.Provider>
  );
}

/** The control that opens the sidebar on a phone. */
function PhoneTrigger() {
  const context = useMemo(
    () => ({
      state: "expanded" as const,
      open: true,
      setOpen: nothing,
      isMobile: true,
      openMobile: false,
      setOpenMobile: nothing,
      toggleSidebar: nothing,
    }),
    [],
  );
  return (
    <SidebarContext.Provider value={context}>
      <SidebarTrigger variant="outline" unreadCount={UNREAD.count} />
    </SidebarContext.Provider>
  );
}

const PARTS: readonly AnatomyPart[] = [
  {
    name: "dsPartSidebarBrand",
    text: "dsPartSidebarBrandText",
    target: '[data-part="brand"]',
    beside: true,
  },
  {
    name: "dsPartSidebarSearch",
    text: "dsPartSidebarSearchText",
    target: '[data-part="search"]',
    beside: true,
  },
  {
    name: "dsPartSidebarPersonal",
    text: "dsPartSidebarPersonalText",
    target: '[data-part="personal"]',
    beside: true,
  },
  {
    name: "dsPartSidebarWork",
    text: "dsPartSidebarWorkText",
    target: '[data-part="work"]',
    beside: true,
  },
  {
    name: "dsPartSidebarAccount",
    text: "dsPartSidebarAccountText",
    target: '[data-part="account"]',
    beside: true,
  },
];

export const SIDEBAR_DOC: ComponentDoc = {
  purpose: "dsDocSidebarPurpose",
  usage: "dsDocSidebarUsage",
  accessibility: "dsDocSidebarA11y",
  preview: (
    <Preview>
      <SampleSidebar />
    </Preview>
  ),
  variantNotes: [
    {
      label: 'collapsible="icon"',
      title: "dsVariantSidebarIcons",
      text: "dsVariantSidebarIconsText",
      demo: <SampleSidebar iconsOnly />,
    },
    {
      label: "NotificationSidebarTrigger",
      title: "dsVariantSidebarPhone",
      text: "dsVariantSidebarPhoneText",
      demo: <PhoneTrigger />,
    },
  ],
  anatomy: (
    <Anatomy parts={PARTS}>
      <SampleSidebar />
    </Anatomy>
  ),
  props: [
    requiredProp("SidebarNavGroup label", "string", "dsPropSidebarGroupLabel"),
    requiredProp("SidebarNavGroup items", "SidebarNavItem[]", "dsPropSidebarGroupItems"),
    requiredProp("SidebarNavGroup pathname", "string", "dsPropSidebarGroupPath"),
    prop("SidebarNavGroup unread", "{ href, count }", "dsPropSidebarGroupUnread"),
    requiredProp("SidebarNavGroup collapsed", "boolean", "dsPropSidebarGroupCollapsed"),
    requiredProp(
      "SidebarNavGroup onCollapsedChange",
      "(collapsed: boolean) => void",
      "dsPropSidebarGroupChange",
    ),
    prop("SidebarNavGroup onApproach", "(href: string) => void", "dsPropSidebarGroupApproach"),
  ],
  guidelines: [
    {
      rule: "dsRuleSidebarPlace",
      why: "dsRuleSidebarPlaceWhy",
      do: { text: "dsRuleSidebarPlaceDo", demo: <SampleSidebar whole={false} /> },
      dont: {
        text: "dsRuleSidebarPlaceDont",
        demo: <SampleSidebar whole={false} work={VIEWS_AS_PLACES} />,
      },
    },
    {
      rule: "dsRuleSidebarOpen",
      why: "dsRuleSidebarOpenWhy",
      do: {
        text: "dsRuleSidebarOpenDo",
        demo: <SampleSidebar whole={false} start="/applications" />,
      },
      dont: {
        text: "dsRuleSidebarOpenDont",
        demo: <SampleSidebar whole={false} start="/enterprises" />,
      },
    },
  ],
  related: ["underline-nav", "back-link", "page-header", "tooltip"],
};
