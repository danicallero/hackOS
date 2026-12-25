"use client";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useParams, useSearchParams } from "next/navigation";
import { BackLink } from "@/components/common/back-link";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageState } from "@/components/common/page-state";
import { SkeletonProperties, SkeletonRegion, SkeletonSection } from "@/components/common/skeletons";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { HelpdeskError, useHelpdesk } from "@/components/help-desk/shared";
import { apiErrorText } from "@/lib/api-error-text";
import type { HelpRequest } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { requestListSource } from "../../navigation";
import { PublishProfileNotice } from "../../publish-profile-notice";
import { RequestDetail } from "../../request-list";

/** H64-H66 */
export default function RequestPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useLocale();
  const from = useSearchParams().get("from");
  const source = requestListSource(from);
  const helper = useCan(CAPABILITIES.HELPDESK_OFFER);
  const requester = useCan(CAPABILITIES.HELPDESK_REQUEST);
  const resource = useHelpdesk<HelpRequest>(
    ["request", id],
    `/api/helpdesk/requests/${encodeURIComponent(id)}`,
  );
  const request = resource.data;
  const mine = requester && !(helper && request?.viewer.notified);
  const returnTo =
    source ?? (mine ? "/help-desk?tab=mine" : helper ? "/help-desk?tab=claims" : "/help-desk");
  const back = <BackLink href={returnTo} label={t("helpDeskAllRequests")} />;
  if (resource.error && !request) {
    return (
      <PageState
        title={t("helpDeskLoadError")}
        description={apiErrorText(resource.error, t, t("helpDeskLoadError"))}
        back={{ href: returnTo, label: t("helpDeskAllRequests") }}
        error={resource.error}
        onRetry={resource.refetch}
      />
    );
  }
  return (
    <PageLayout width="reading">
      <PageHeader
        context={back}
        title={
          request
            ? (request.requester?.displayName ?? t("helpDeskRemovedAccount"))
            : t("helpDeskViewRequest")
        }
      />
      {resource.stale ? (
        <StaleDataNotice error={resource.staleError} onRetry={resource.refetch} />
      ) : null}
      {resource.error ? <HelpdeskError error={resource.error} retry={resource.refetch} /> : null}
      {resource.loading ? (
        <SkeletonRegion>
          <SkeletonSection>
            <SkeletonProperties rows={5} />
          </SkeletonSection>
        </SkeletonRegion>
      ) : request ? (
        <>
          {request.status === "open" && !request.viewer.canCancel ? <PublishProfileNotice /> : null}
          <RequestDetail request={request} reload={resource.refetch} source={returnTo} />
        </>
      ) : null}
    </PageLayout>
  );
}
