"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { GearSixIcon } from "@phosphor-icons/react/dist/csr/GearSix";
import { usePathname } from "next/navigation";
import { PageHeader } from "@/components/common/page-header";
import { UnderlineNav } from "@/components/common/underline-nav";
import { LinkIconButton } from "@/components/ui/link-button";
import { useUnreadCount } from "@/hooks/use-unread-count";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";

/** H17: company members only see the projects entered in their challenges. */
const managementTab = (manages: boolean) =>
  manages ? "manageProjects" : "projectsFromMyChallenges";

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
    ...(canAny(CAPABILITIES.PROJECTS_READ, CAPABILITIES.PROJECTS_EDIT) || me?.isSponsorRep
      ? [
          {
            href: "/projects",
            label: t(managementTab(canAny(CAPABILITIES.PROJECTS_READ, CAPABILITIES.PROJECTS_EDIT))),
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
      secondaryActions={
        pathname === "/inbox" && (
          <LinkIconButton
            label={t("notificationSettings")}
            variant="outline"
            href="/inbox/preferences"
          >
            <GearSixIcon aria-hidden="true" />
          </LinkIconButton>
        )
      }
    />
  );
}

export function ProjectsSectionHeader({
  primaryAction,
  secondaryActions,
  management = false,
}: {
  primaryAction?: React.ReactNode;
  secondaryActions?: React.ReactNode;
  management?: boolean;
}) {
  const { t } = useLocale();
  const { status, canAny } = useSessionContext();
  const title = status === "authenticated" ? "projects" : "projectGallery";
  const managed = managementTab(canAny(CAPABILITIES.PROJECTS_READ, CAPABILITIES.PROJECTS_EDIT));
  return (
    <PageHeader
      title={t(title)}
      tabTitle={management ? t(managed) : undefined}
      primaryAction={primaryAction}
      secondaryActions={secondaryActions}
      nav={<ProjectsNavigation />}
    />
  );
}
