"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { usePathname } from "next/navigation";
import { AccessDenied } from "@/components/common/access-denied";
import { PageLayout } from "@/components/common/page-layout";
import { HelpDeskSectionHeader } from "@/components/common/section-navigation";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { TabBar } from "@/components/common/tab-bar";
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs";
import { useOwnHelperProfile } from "@/hooks/use-own-helper-profile";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";
import { useUrlTab } from "@/lib/url-tab";
import type { HelpRequest } from "./model";
import { PublishProfileNotice } from "./publish-profile-notice";
import { RequestTable } from "./request-list";
import { HelpdeskError, HelpdeskLoading, useHelpdesk } from "./shared";

type RequestView = "help" | "mine";
const MINE_PATH = "/api/helpdesk/requests/mine";
const OPEN_PATH = "/api/helpdesk/inbox?scope=open";
const TEAM_PATH = "/api/helpdesk/inbox?scope=team";
const VIEW_LABEL: Record<RequestView, MessageKey> = {
  help: "helpDeskHelpView",
  mine: "helpDeskRequests",
};

/** H64-H66: one personal workflow, also served at the published requests/inbox URLs. */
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
  const { tab, setTab } = useUrlTab({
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
  // Claimed first, then the waiting queue, then what was closed: the order of the mobile view.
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
          refetch: () => {
            open.refetch();
            team.refetch();
          },
        }
      : mine;
  if (!allowed) return <AccessDenied ask={t("helpDeskDeniedDesc")} />;
  const scopeTabs =
    views.length > 1 ? (
      <TabBar width="content" aria-label={t("helpDeskAllRequests")}>
        {views.map((value) => (
          <TabsTrigger key={value} value={value}>
            {t(VIEW_LABEL[value])}
          </TabsTrigger>
        ))}
      </TabBar>
    ) : null;
  const content = (
    <div className="space-y-4">
      {resource.stale ? <StaleDataNotice onRetry={resource.refetch} /> : null}
      {resource.error ? <HelpdeskError error={resource.error} retry={resource.refetch} /> : null}
      {view === "help" ? <PublishProfileNotice /> : null}
      {resource.loading ? (
        <HelpdeskLoading />
      ) : resource.data && view ? (
        <RequestTable
          key={view}
          returnHref={`${pathname}?tab=${view}`}
          audience={view === "mine" ? "requester" : "helper"}
          meId={view === "help" ? me?.id : undefined}
          scope={scopeTabs}
          requests={resource.data.requests}
          reload={resource.refetch}
          onClaimed={resource.refetch}
        />
      ) : null}
    </div>
  );
  return (
    <PageLayout>
      <HelpDeskSectionHeader />
      {profile.error ? <HelpdeskError error={profile.error} retry={profile.reload} /> : null}
      {view && views.length === 1 ? (
        content
      ) : view ? (
        <Tabs value={view} onValueChange={setTab}>
          <TabsContent value={view}>{content}</TabsContent>
        </Tabs>
      ) : profile.loading ? (
        <HelpdeskLoading />
      ) : null}
    </PageLayout>
  );
}
