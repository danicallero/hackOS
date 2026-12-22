"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { usePathname } from "next/navigation";
import { HelpDeskSectionHeader } from "@/app/(app)/help-desk/section-header";
import { AccessDenied } from "@/components/common/access-denied";
import { PageLayout } from "@/components/common/page-layout";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { HelpdeskError, useHelpdesk } from "@/components/help-desk/shared";
import { useOwnHelperProfile } from "@/hooks/use-own-helper-profile";
import type { HelpRequest } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";
import { useUrlTab } from "@/lib/url-tab";
import { PublishProfileNotice } from "./publish-profile-notice";
import { RequestTable } from "./request-list";

type RequestView = "help" | "mine";
const MINE_PATH = "/api/helpdesk/requests/mine";
const OPEN_PATH = "/api/helpdesk/inbox?scope=open";
const TEAM_PATH = "/api/helpdesk/inbox?scope=team";

/** H64-H66: also served at the published requests/inbox URLs. */
export default function HelpdeskPage() {
  const { can, canAny, me } = useSessionContext();
  const { t } = useLocale();
  const pathname = usePathname();
  const profile = useOwnHelperProfile();
  const allowed = canAny(
    CAPABILITIES.HELPDESK_REQUEST,
    CAPABILITIES.HELPDESK_OFFER,
    CAPABILITIES.HELPDESK_COVERAGE,
  );
  const canRequest = can(CAPABILITIES.HELPDESK_REQUEST);
  const helper = can(CAPABILITIES.HELPDESK_OFFER) && profile.data?.eligible === true;
  const views: RequestView[] = [
    ...(helper ? (["help"] as const) : []),
    ...(canRequest ? (["mine"] as const) : []),
  ];
  const defaultView =
    pathname === "/help-desk/requests" && canRequest ? "mine" : (views[0] ?? "mine");
  const { tab } = useUrlTab({
    values: views,
    defaultValue: defaultView,
    aliases: { open: "help", claims: "help", assigned: "help" },
  });
  const view = views.includes(tab) ? tab : views[0];
  const mine = useHelpdesk<{ requests: HelpRequest[] }>(
    ["home", "mine"],
    MINE_PATH,
    allowed && canRequest,
  );
  const open = useHelpdesk<{ requests: HelpRequest[] }>(
    ["home", "open"],
    OPEN_PATH,
    allowed && helper,
  );
  const team = useHelpdesk<{ requests: HelpRequest[] }>(
    ["home", "team"],
    TEAM_PATH,
    allowed && helper,
  );
  // Same order as the mobile view.
  const resource =
    view === "help"
      ? {
          data:
            open.data && team.data
              ? {
                  requests: [
                    ...team.data.requests.filter((request) => request.status === "claimed"),
                    ...open.data.requests,
                    ...team.data.requests.filter((request) => request.status !== "claimed"),
                  ],
                }
              : null,
          loading: open.loading || team.loading,
          error: open.error ?? team.error,
          stale: open.stale || team.stale,
          staleError: open.staleError ?? team.staleError,
          refetch: () => {
            open.refetch();
            team.refetch();
          },
        }
      : mine;
  if (!allowed) return <AccessDenied ask={t("helpDeskDeniedDesc")} />;
  const content = (
    <div className="space-y-4">
      {resource.stale ? (
        <StaleDataNotice error={resource.staleError} onRetry={resource.refetch} />
      ) : null}
      {resource.error ? <HelpdeskError error={resource.error} retry={resource.refetch} /> : null}
      {resource.loading ? (
        <RequestListLoading />
      ) : resource.data && view ? (
        <RequestTable
          key={view}
          returnHref={`${pathname}?tab=${view}`}
          audience={view === "mine" ? "requester" : "helper"}
          meId={view === "help" ? me?.id : undefined}
          requests={resource.data.requests}
          reload={resource.refetch}
          onClaimed={resource.refetch}
        />
      ) : null}
    </div>
  );
  return (
    <PageLayout width="workspace">
      <HelpDeskSectionHeader actions={view === "help" ? <PublishProfileNotice compact /> : null} />
      {profile.error ? <HelpdeskError error={profile.error} retry={profile.reload} /> : null}
      {view ? content : profile.loading ? <RequestListLoading /> : null}
    </PageLayout>
  );
}

function RequestListLoading() {
  return (
    <SkeletonRegion>
      <SkeletonRows rows={5} meta />
    </SkeletonRegion>
  );
}
