"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { useSearchParams } from "next/navigation";
import { AccessDenied } from "@/components/common/access-denied";
import { ObjectViewsNav } from "@/components/common/object-views-nav";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PresenceExportPanel } from "@/components/exports/presence-export-panel";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, type PresenceHours } from "@/lib/logistics";
import { allowedViews, PEOPLE_VIEWS, type PeopleViewId, resolveView } from "@/lib/object-views";
import { useCan, useSessionContext } from "@/lib/session";
import { HelpersDirectory } from "../help-desk/helpers/helpers-directory";
import { invitationScope } from "./invitation-scope";
import { InvitationsScreen } from "./invitations-tab";
import { AllPeopleView } from "./views/all-people";
import { CertificatesGear } from "./views/certificates-gear";
import { AttendanceCertificatesTab } from "./views/certificates-tab";
import { HoursTab } from "./views/hours-tab";
import { OverviewTab } from "./views/overview-tab";
import { PeopleTab } from "./views/people-tab";
import { ScanPeopleView } from "./views/scan-people";
import { queryLoadError } from "./views/shared";

/**
 * People: one list, several views (object-first IA, H8). Each view is gated by
 * its own capabilities; a caller lands on the first view they may open.
 */
export default function PeoplePage() {
  const { t } = useLocale();
  const { canAny } = useSessionContext();
  const requested = useSearchParams().get("view");
  const views = allowedViews(PEOPLE_VIEWS, canAny);
  const current = resolveView(views, requested === "accreditation" ? "all" : requested);
  if (!current) return <AccessDenied ask={t("workspacePeople")} />;
  const nav = <ObjectViewsNav views={PEOPLE_VIEWS} current={current.id} label={t("peopleViews")} />;
  return <PeopleView key={current.id} view={current.id} nav={nav} />;
}

function PeopleView({ view, nav }: { view: PeopleViewId; nav: React.ReactNode }) {
  const canReadUsers = useCan(CAPABILITIES.USERS_READ);
  const canAccredit = useCan(CAPABILITIES.ACCREDIT_SCAN);
  const canPresence = useCan(CAPABILITIES.PRESENCE_SCAN);
  const canStatistics = useCan(CAPABILITIES.LOGISTICS_STATS);
  const canInvite = useCan(CAPABILITIES.INVITES_MANAGE);
  const canManageSponsors = useCan(CAPABILITIES.SPONSORS_MANAGE);
  switch (view) {
    case "all":
      if (canReadUsers) return <AllPeopleView nav={nav} />;
      if (canAccredit || canPresence || canStatistics)
        return (
          <ViewFrame nav={nav}>
            <PeopleTab />
          </ViewFrame>
        );
      return <ScanPeopleView nav={nav} />;
    case "presence":
      return <PresenceView nav={nav} />;
    case "hours":
      return <HoursView nav={nav} />;
    case "certificates":
      return (
        <ViewFrame nav={nav} actions={<CertificatesGear />}>
          <AttendanceCertificatesTab />
        </ViewFrame>
      );
    case "helpers":
      return (
        <HelpersDirectory
          header={<PeopleHeader nav={nav} />}
          personHref={canReadUsers ? (userId) => `/users/${userId}` : undefined}
        />
      );
    case "invites":
      return (
        <InvitationsScreen
          nav={nav}
          sponsorOnly={invitationScope({ canInvite, canManageSponsors }) === "sponsor"}
        />
      );
  }
}

function PeopleHeader({ nav, actions }: { nav: React.ReactNode; actions?: React.ReactNode }) {
  const { t } = useLocale();
  return <PageHeader title={t("workspacePeople")} nav={nav} secondaryActions={actions} />;
}

function ViewFrame({
  nav,
  actions,
  children,
}: {
  nav: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <PageLayout width="workspace">
      <div className="flex flex-col gap-(--page-section-gap)">
        <PeopleHeader nav={nav} actions={actions} />
        {children}
      </div>
    </PageLayout>
  );
}

const PRESENCE_EVENTS = [EVENTS.LOGISTICS_PRESENCE_SCAN, EVENTS.LOGISTICS_ACTIVITY_SCAN];

/** Who is inside and what needs a repair (H24). */
function PresenceView({ nav }: { nav: React.ReactNode }) {
  return (
    <ViewFrame nav={nav} actions={<PresenceExport />}>
      <OverviewTab />
    </ViewFrame>
  );
}

/** Each person's hours (H24). */
function HoursView({ nav }: { nav: React.ReactNode }) {
  const { t } = useLocale();
  const hours = useLiveQuery<PresenceHours[]>(
    logisticsApi.presenceHours,
    REALTIME_SCOPES.LOGISTICS,
    PRESENCE_EVENTS,
    { debounceMs: 400, resourceKey: ["logistics", "presence", "hours"] },
  );
  return (
    <ViewFrame nav={nav} actions={<PresenceExport />}>
      <HoursTab
        hours={hours.data ?? []}
        loading={hours.loading}
        hoursError={queryLoadError(hours.error, t, t("couldNotLoadStatistics"), hours.refetch)}
      />
    </ViewFrame>
  );
}

function PresenceExport() {
  return useCan(CAPABILITIES.LOGISTICS_STATS) ? <PresenceExportPanel /> : null;
}
