"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { usePathname } from "next/navigation";
import { BackLink } from "@/components/common/back-link";
import { PageHeader } from "@/components/common/page-header";
import { UnderlineNav } from "@/components/common/underline-nav";
import { useUnreadCount } from "@/hooks/use-unread-count";
import { useLocale } from "@/lib/i18n";
import { projectsTitle } from "@/lib/nav";
import { useSessionContext } from "@/lib/session";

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

export function HomeSectionHeader() {
  const { t } = useLocale();
  const pathname = usePathname();
  return (
    <div className="space-y-(--page-section-gap)">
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
    <div className="space-y-(--page-section-gap)">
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
