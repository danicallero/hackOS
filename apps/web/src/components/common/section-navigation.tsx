"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { Icon } from "@phosphor-icons/react";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/csr/CalendarDots";
import { ChartBarIcon } from "@phosphor-icons/react/dist/csr/ChartBar";
import { ClockIcon } from "@phosphor-icons/react/dist/csr/Clock";
import { FolderSimpleIcon } from "@phosphor-icons/react/dist/csr/FolderSimple";
import { GearSixIcon } from "@phosphor-icons/react/dist/csr/GearSix";
import { ImagesIcon } from "@phosphor-icons/react/dist/csr/Images";
import { InfoIcon } from "@phosphor-icons/react/dist/csr/Info";
import { TrayIcon } from "@phosphor-icons/react/dist/csr/Tray";
import { UserCircleIcon } from "@phosphor-icons/react/dist/csr/UserCircle";
import { UsersThreeIcon } from "@phosphor-icons/react/dist/csr/UsersThree";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import type { HelperCard } from "@/app/(app)/help-desk/model";
import { HelpdeskClosedNotice } from "@/app/(app)/help-desk/requests/closed-notice";
import { RequestHelpAction } from "@/app/(app)/help-desk/requests/request-help-action";
import { loadHelpers, useHelpdesk } from "@/app/(app)/help-desk/shared";
import { ActionGroup } from "@/components/common/action-group";
import { BackLink } from "@/components/common/back-link";
import { IconButton } from "@/components/common/icon-button";
import { PageHeader } from "@/components/common/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useHelpdeskSchedule } from "@/hooks/use-helpdesk-schedule";
import { useOwnHelperProfile } from "@/hooks/use-own-helper-profile";
import { useUnreadCount } from "@/hooks/use-unread-count";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";
import { cn } from "@/lib/utils";

/**
 * Sibling routes of one workspace share this view-transition name, so the
 * title and tabs stay put while only the content below crossfades.
 */
export const SECTION_HEADER_TRANSITION = { viewTransitionName: "section-header" } as const;

function ProjectsNavigation() {
  const { t } = useLocale();
  const { status, isPureApplicant, canAny, me } = useSessionContext();
  const pathname = usePathname();
  if (status !== "authenticated") return null;
  return (
    <ActionGroup role="navigation" aria-label={t("projects")}>
      {!isPureApplicant && (
        <Button
          asChild
          variant={pathname.startsWith("/my-project") ? "secondary" : "ghost"}
          size="sm"
        >
          <Link
            href={pathname.startsWith("/my-project/") ? "/my-project?view=all" : "/my-project"}
            aria-current={pathname.startsWith("/my-project") ? "page" : undefined}
          >
            <FolderSimpleIcon aria-hidden="true" />
            {t("myProjects")}
          </Link>
        </Button>
      )}
      <Button asChild variant={pathname.startsWith("/gallery") ? "secondary" : "ghost"} size="sm">
        <Link href="/gallery" aria-current={pathname.startsWith("/gallery") ? "page" : undefined}>
          <ImagesIcon aria-hidden="true" />
          {t("projectGallery")}
        </Link>
      </Button>
      {(canAny(CAPABILITIES.PROJECTS_READ, CAPABILITIES.PROJECTS_EDIT) ||
        me?.isEnterpriseJudge ||
        me?.isSponsorRep) && (
        <Button
          asChild
          variant={pathname.startsWith("/projects") ? "secondary" : "ghost"}
          size="sm"
        >
          <Link
            href="/projects"
            aria-current={pathname.startsWith("/projects") ? "page" : undefined}
          >
            <FolderSimpleIcon aria-hidden="true" />
            {t("manageProjects")}
          </Link>
        </Button>
      )}
    </ActionGroup>
  );
}

/** A section's sibling views as pills beside its title (`HomeSectionHeader`'s row). */
export function SectionNavigation({
  label,
  items,
  className,
}: {
  label: string;
  items: ReadonlyArray<{
    href: string;
    label: string;
    icon?: Icon;
    current: boolean;
    count?: number;
  }>;
  className?: string;
}) {
  const list = useRef<HTMLDivElement>(null);
  const currentHref = items.find((item) => item.current)?.href;
  // A scrolling row (narrow screens) must not hide the view a deep link opened.
  useEffect(() => {
    const row = list.current;
    if (!currentHref || !row || row.scrollWidth <= row.clientWidth) return;
    row
      .querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [currentHref]);
  return (
    <ActionGroup
      ref={list}
      role="navigation"
      aria-label={label}
      className={cn(
        "max-w-full flex-nowrap overflow-x-auto overscroll-x-contain scrollbar-none [&::-webkit-scrollbar]:hidden [&>*]:shrink-0",
        className,
      )}
    >
      {items.map(({ href, label, icon: Icon, current, count = 0 }) => (
        <Button key={href} asChild variant={current ? "secondary" : "ghost"} size="sm">
          <Link href={href} aria-current={current ? "page" : undefined}>
            {Icon && <Icon aria-hidden="true" />}
            {label}
            {count > 0 && <Badge className="min-w-5 px-1.5 tabular-nums">{count}</Badge>}
          </Link>
        </Button>
      ))}
    </ActionGroup>
  );
}

function HomeNavigation() {
  const { t } = useLocale();
  const { isPureApplicant } = useSessionContext();
  const pathname = usePathname();
  const unread = useUnreadCount();
  const items = [
    {
      href: "/event",
      label: t("eventInformation"),
      icon: InfoIcon,
      current: pathname === "/event" || pathname.startsWith("/challenge/"),
    },
    {
      href: "/timetable",
      label: t("schedule"),
      icon: CalendarDotsIcon,
      current: pathname === "/timetable",
    },
    ...(!isPureApplicant
      ? [
          {
            href: "/inbox",
            label: t("inbox"),
            icon: TrayIcon,
            current: pathname === "/inbox",
            count: unread,
          },
        ]
      : []),
  ];
  return <SectionNavigation label={t("home")} items={items} />;
}

/** Shared parent headers keep the same title, width and navigation tracks on sibling routes. */
export function HomeSectionHeader() {
  const { t } = useLocale();
  const pathname = usePathname();
  return (
    <div className="space-y-(--page-section-gap)" style={SECTION_HEADER_TRANSITION}>
      <PageHeader
        title={t("home")}
        tabTitle={t(
          pathname === "/timetable"
            ? "schedule"
            : pathname === "/inbox"
              ? "inbox"
              : "eventInformation",
        )}
        nav={<HomeNavigation />}
      />
    </div>
  );
}

export function ProjectsSectionHeader({
  recordAction,
  recordName,
  recordState,
  primaryAction,
  secondaryActions,
  management = false,
}: {
  recordAction?: React.ReactNode;
  recordName?: string;
  recordState?: React.ReactNode;
  primaryAction?: React.ReactNode;
  secondaryActions?: React.ReactNode;
  management?: boolean;
}) {
  const { t } = useLocale();
  const { status } = useSessionContext();
  const pathname = usePathname();
  const galleryRecord = pathname.startsWith("/gallery");
  const authenticated = status === "authenticated";
  const backHref = management ? "/projects" : galleryRecord ? "/gallery" : "/my-project?view=all";
  const backLabel = t(
    management ? "manageProjects" : galleryRecord ? "projectGallery" : "myProjects",
  );
  return (
    <div className="space-y-(--page-section-gap)" style={SECTION_HEADER_TRANSITION}>
      <PageHeader
        title={
          recordName ??
          t(management ? "manageProjects" : authenticated ? "projects" : "projectGallery")
        }
        context={recordName ? <BackLink href={backHref} label={backLabel} /> : undefined}
        state={recordState}
        primaryAction={recordAction ?? primaryAction}
        secondaryActions={secondaryActions}
        nav={recordName ? undefined : <ProjectsNavigation />}
      />
      {recordName ? <ProjectsNavigation /> : null}
    </div>
  );
}

/** H64: why Request help is disabled, shown to the people who would use it. */
function HelpDeskClosed() {
  const allowed = useSessionContext().can(CAPABILITIES.HELPDESK_REQUEST);
  const hours = useHelpdeskSchedule(allowed);
  return allowed ? <HelpdeskClosedNotice schedule={hours.data} /> : null;
}

function HelpDeskNavigation() {
  const { t } = useLocale();
  const { canAny } = useSessionContext();
  const pathname = usePathname();
  const requested = useSearchParams().get("tab");
  const tab =
    requested && ["mine", "open", "claims"].includes(requested)
      ? requested
      : pathname === "/help-desk/inbox"
        ? "open"
        : null;
  const suffix = tab ? `?tab=${tab}` : "";
  const allowed = canAny(
    CAPABILITIES.HELPDESK_REQUEST,
    CAPABILITIES.HELPDESK_OFFER,
    CAPABILITIES.HELPDESK_COVERAGE,
  );
  const directory = useHelpdesk<{ helpers: HelperCard[] }>(
    ["helpers"],
    "/api/helpdesk/helpers",
    allowed,
    loadHelpers,
  );
  const available = directory.data?.helpers.filter((helper) => helper.availableNow).length ?? 0;
  const items = [
    {
      href: "/help-desk",
      label: t("helpDeskAllRequests"),
      icon: TrayIcon,
      visible: canAny(CAPABILITIES.HELPDESK_REQUEST, CAPABILITIES.HELPDESK_OFFER),
      active:
        pathname === "/help-desk" ||
        pathname.startsWith("/help-desk/requests") ||
        pathname === "/help-desk/inbox",
    },
    {
      href: "/help-desk/helpers",
      label: t("helpDeskHelpers"),
      icon: UsersThreeIcon,
      visible: allowed,
      active: pathname.startsWith("/help-desk/helpers"),
    },
  ];
  return (
    <ActionGroup role="navigation" aria-label={t("helpDeskTitle")}>
      {items
        .filter((item) => item.visible)
        .map(({ href, label, icon: Icon, active }) => (
          <Button key={href} asChild variant={active ? "secondary" : "ghost"} size="sm">
            <Link href={`${href}${suffix}`} aria-current={active ? "page" : undefined}>
              <Icon aria-hidden="true" />
              {label}
              {href === "/help-desk/helpers" && directory.data ? (
                <Badge
                  variant="secondary"
                  className="gap-1 tabular-nums"
                  title={t("helpDeskAvailableCount", { count: available })}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-1.5 rounded-full",
                      available > 0 ? "bg-success" : "bg-muted-foreground/50",
                    )}
                  />
                  <span aria-hidden="true">{available}</span>
                  <span className="sr-only">
                    {t("helpDeskAvailableCount", { count: available })}
                  </span>
                </Badge>
              ) : null}
            </Link>
          </Button>
        ))}
    </ActionGroup>
  );
}

/** H61/H67: Hours, Coverage and the caller's own support profile live in the header's options menu. */
function HelpDeskOptions() {
  const { t } = useLocale();
  const { can } = useSessionContext();
  const own = useOwnHelperProfile();
  const entries = [
    {
      href: "/help-desk/hours",
      label: t("helpDeskHours"),
      icon: ClockIcon,
      visible: can(CAPABILITIES.HELPDESK_MANAGE),
    },
    {
      href: "/help-desk/coverage",
      label: t("helpDeskCoverage"),
      icon: ChartBarIcon,
      visible: can(CAPABILITIES.HELPDESK_COVERAGE),
    },
    {
      // Eligibility covers accepted mentors before their role is assigned.
      href: "/settings/profile?tab=mentoring",
      label: t("helpDeskMySupportProfile"),
      icon: UserCircleIcon,
      visible: own.data?.eligible === true,
    },
  ].filter((entry) => entry.visible);
  if (entries.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton label={t("helpDeskOptions")} variant="outline">
          <GearSixIcon aria-hidden="true" />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {entries.map(({ href, label, icon: Icon }) => (
          <DropdownMenuItem key={href} asChild>
            <Link href={href}>
              <Icon aria-hidden="true" />
              {label}
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** H61-H67: the help desk's title and sibling routes, the same on each of its lists. */
export function HelpDeskSectionHeader({ meta }: { meta?: React.ReactNode }) {
  const { t } = useLocale();
  return (
    <div className="space-y-(--page-section-gap)" style={SECTION_HEADER_TRANSITION}>
      <PageHeader
        title={t("helpDeskTitle")}
        meta={meta}
        secondaryActions={<HelpDeskOptions />}
        primaryAction={<RequestHelpAction />}
        nav={<HelpDeskNavigation />}
      />
      <HelpDeskClosed />
    </div>
  );
}
