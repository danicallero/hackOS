"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ChartBarIcon } from "@phosphor-icons/react/dist/csr/ChartBar";
import { ClockIcon } from "@phosphor-icons/react/dist/csr/Clock";
import { GearSixIcon } from "@phosphor-icons/react/dist/csr/GearSix";
import { UploadSimpleIcon } from "@phosphor-icons/react/dist/csr/UploadSimple";
import { UserCircleIcon } from "@phosphor-icons/react/dist/csr/UserCircle";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { usePublishProfileHref } from "@/app/(app)/help-desk/publish-profile-notice";
import { HelpdeskClosedNotice } from "@/app/(app)/help-desk/requests/closed-notice";
import { RequestHelpAction } from "@/app/(app)/help-desk/requests/request-help-action";
import { CountChip } from "@/components/common/count-chip";
import { PageHeader } from "@/components/common/page-header";
import { UnderlineNav } from "@/components/common/underline-nav";
import { loadHelpers, useHelpdesk } from "@/components/help-desk/shared";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { useHelpdeskSchedule } from "@/hooks/use-helpdesk-schedule";
import { useIsMobile } from "@/hooks/use-mobile";
import { useOwnHelperProfile } from "@/hooks/use-own-helper-profile";
import type { HelperCard } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";
import { cn } from "@/lib/utils";

/** H64 */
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
  // H64-H66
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

/** H61/H67 */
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
      // Accepted mentors are eligible before their role is assigned.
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

/** H61-H67 */
export function HelpDeskSectionHeader({
  meta,
  actions,
}: {
  meta?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const { t } = useLocale();
  const _isMobile = useIsMobile();
  return (
    <div className="space-y-(--page-section-gap)">
      <PageHeader
        title={t("helpDeskTitle")}
        meta={meta}
        secondaryActions={<HelpDeskOptions withPublish={Boolean(actions)} />}
        primaryAction={<RequestHelpAction />}
        nav={<HelpDeskNavigation />}
      />
      <HelpDeskClosed />
    </div>
  );
}
