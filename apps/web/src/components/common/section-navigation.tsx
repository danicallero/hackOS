"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ChartBarIcon } from "@phosphor-icons/react/dist/csr/ChartBar";
import { ClockIcon } from "@phosphor-icons/react/dist/csr/Clock";
import { GearSixIcon } from "@phosphor-icons/react/dist/csr/GearSix";
import { UploadSimpleIcon } from "@phosphor-icons/react/dist/csr/UploadSimple";
import { UserCircleIcon } from "@phosphor-icons/react/dist/csr/UserCircle";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { HelperCard } from "@/app/(app)/help-desk/model";
import { usePublishProfileHref } from "@/app/(app)/help-desk/publish-profile-notice";
import { HelpdeskClosedNotice } from "@/app/(app)/help-desk/requests/closed-notice";
import { RequestHelpAction } from "@/app/(app)/help-desk/requests/request-help-action";
import { loadHelpers, useHelpdesk } from "@/app/(app)/help-desk/shared";
import { BackLink } from "@/components/common/back-link";
import { CountChip } from "@/components/common/count-chip";
import { IconButton } from "@/components/common/icon-button";
import { PageHeader } from "@/components/common/page-header";
import { UnderlineNav } from "@/components/common/underline-nav";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useHelpdeskSchedule } from "@/hooks/use-helpdesk-schedule";
import { useIsMobile } from "@/hooks/use-mobile";
import { useOwnHelperProfile } from "@/hooks/use-own-helper-profile";
import { useUnreadCount } from "@/hooks/use-unread-count";
import { useLocale } from "@/lib/i18n";
import { projectsTitle } from "@/lib/nav";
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
  const items = [
    ...(!isPureApplicant
      ? [
          {
            href: pathname.startsWith("/my-project/") ? "/my-project?view=all" : "/my-project",
            label: t("myProjects"),
            current: pathname.startsWith("/my-project"),
          },
        ]
      : []),
    { href: "/gallery", label: t("projectGallery"), current: pathname.startsWith("/gallery") },
    ...(canAny(CAPABILITIES.PROJECTS_READ, CAPABILITIES.PROJECTS_EDIT) ||
    me?.isEnterpriseJudge ||
    me?.isSponsorRep
      ? [
          {
            href: "/projects",
            label: t(projectsTitle(canAny(CAPABILITIES.PROJECTS_READ, CAPABILITIES.PROJECTS_EDIT))),
            current: pathname.startsWith("/projects") || pathname.startsWith("/queue/reviews"),
          },
        ]
      : []),
  ];
  return <UnderlineNav label={t("projects")} items={items} />;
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
      current: pathname === "/event" || pathname.startsWith("/challenge/"),
    },
    {
      href: "/timetable",
      label: t("schedule"),
      current: pathname === "/timetable",
    },
    ...(!isPureApplicant
      ? [
          {
            href: "/inbox",
            label: t("inbox"),
            current: pathname === "/inbox",
            count: unread,
          },
        ]
      : []),
  ];
  return <UnderlineNav label={t("home")} items={items} />;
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
  const { status, canAny } = useSessionContext();
  const pathname = usePathname();
  const galleryRecord = pathname.startsWith("/gallery");
  const workspaceTitle = projectsTitle(
    canAny(CAPABILITIES.PROJECTS_READ, CAPABILITIES.PROJECTS_EDIT),
  );
  const authenticated = status === "authenticated";
  const backHref = management ? "/projects" : galleryRecord ? "/gallery" : "/my-project?view=all";
  const backLabel = t(
    management ? workspaceTitle : galleryRecord ? "projectGallery" : "myProjects",
  );
  return (
    <div className="space-y-(--page-section-gap)" style={SECTION_HEADER_TRANSITION}>
      <PageHeader
        title={
          recordName ??
          t(management ? workspaceTitle : authenticated ? "projects" : "projectGallery")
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
  const { can, canAny } = useSessionContext();
  const pathname = usePathname();
  const requested = useSearchParams().get("tab");
  const profile = useOwnHelperProfile();
  const allowed = canAny(
    CAPABILITIES.HELPDESK_REQUEST,
    CAPABILITIES.HELPDESK_OFFER,
    CAPABILITIES.HELPDESK_COVERAGE,
  );
  const canRequest = can(CAPABILITIES.HELPDESK_REQUEST);
  const helper = can(CAPABILITIES.HELPDESK_OFFER) && profile.data?.eligible === true;
  // H64-H66: helping and asking are the request list's two views, beside the team.
  const onRequests =
    pathname === "/help-desk" ||
    pathname.startsWith("/help-desk/requests") ||
    pathname === "/help-desk/inbox";
  const requestedView =
    requested === "mine"
      ? "mine"
      : requested && ["help", "open", "claims", "assigned"].includes(requested)
        ? "help"
        : null;
  const requestView =
    requestedView === "mine" && canRequest
      ? "mine"
      : requestedView === "help" && helper
        ? "help"
        : pathname === "/help-desk/requests" && canRequest
          ? "mine"
          : helper
            ? "help"
            : "mine";
  const directory = useHelpdesk<{ helpers: HelperCard[] }>(
    ["helpers"],
    "/api/helpdesk/helpers",
    allowed,
    loadHelpers,
  );
  const available = directory.data?.helpers.filter((helper) => helper.availableNow).length ?? 0;
  const items = [
    {
      href: "/help-desk?tab=help",
      label: t("helpDeskHelpView"),
      visible: helper,
      active: onRequests && requestView === "help",
    },
    {
      href: "/help-desk?tab=mine",
      label: t(helper ? "helpDeskRequests" : "helpDeskAllRequests"),
      visible: canRequest,
      active: onRequests && requestView === "mine",
    },
    {
      href: "/help-desk/helpers",
      label: t("helpDeskHelpers"),
      visible: allowed,
      active: pathname.startsWith("/help-desk/helpers"),
    },
  ];
  return (
    <UnderlineNav
      label={t("helpDeskTitle")}
      items={items
        .filter((item) => item.visible)
        .map(({ href, label, active }) => ({
          href,
          label,
          current: active,
          badge:
            href === "/help-desk/helpers" && directory.data ? (
              <CountChip title={t("helpDeskAvailableCount", { count: available })}>
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-1.5 rounded-full",
                    available > 0 ? "bg-success" : "bg-muted-foreground/50",
                  )}
                />
                <span aria-hidden="true">{available}</span>
                <span className="sr-only">{t("helpDeskAvailableCount", { count: available })}</span>
              </CountChip>
            ) : undefined,
        }))}
    />
  );
}

/** H61/H67: Hours, Coverage and the caller's own support profile live in the header's options menu. */
function HelpDeskOptions({ withPublish = false }: { withPublish?: boolean }) {
  const { t } = useLocale();
  const { can } = useSessionContext();
  const own = useOwnHelperProfile();
  const publishHref = usePublishProfileHref();
  const publish = withPublish ? publishHref : null;
  const entries = [
    {
      href: publish ?? "",
      label: t("helpDeskPublishProfile"),
      icon: UploadSimpleIcon,
      visible: publish !== null,
    },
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
        <IconButton label={t("helpDeskOptions")} variant="outline" className="relative">
          <GearSixIcon aria-hidden="true" />
          {publish && (
            <span
              aria-hidden="true"
              className="absolute top-1 right-1 size-2 rounded-full bg-warning"
            />
          )}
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
export function HelpDeskSectionHeader({
  meta,
  actions,
}: {
  meta?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const { t } = useLocale();
  const isMobile = useIsMobile();
  return (
    <div className="space-y-(--page-section-gap)" style={SECTION_HEADER_TRANSITION}>
      <PageHeader
        title={t("helpDeskTitle")}
        meta={meta}
        secondaryActions={!isMobile && <HelpDeskOptions withPublish={Boolean(actions)} />}
        primaryAction={!isMobile && <RequestHelpAction />}
        mobileAction={
          isMobile && (
            <div className="flex items-center gap-2">
              <HelpDeskOptions withPublish={Boolean(actions)} />
              <RequestHelpAction compact />
            </div>
          )
        }
        nav={<HelpDeskNavigation />}
      />
      <HelpDeskClosed />
    </div>
  );
}
