"use client";
import { useParams, useSearchParams } from "next/navigation";
import { BackLink } from "@/components/common/back-link";
import { EmptyState } from "@/components/common/empty-state";
import { PageLayout } from "@/components/common/page-layout";
import {
  SkeletonIdentity,
  SkeletonProperties,
  SkeletonRegion,
} from "@/components/common/skeletons";
import { useLocale } from "@/lib/i18n";
import { PersonProfile } from "../../../../people/[userId]/person-detail";
import type { HelpRequest } from "../../../model";
import { requestListSource } from "../../../navigation";
import { HelpdeskError, useHelpdesk } from "../../../shared";

/** H64: the requester's public profile, read from the request a helper can see. */
export default function RequesterPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useLocale();
  const source = requestListSource(useSearchParams().get("from"));
  const resource = useHelpdesk<HelpRequest>(
    ["request", id],
    `/api/helpdesk/requests/${encodeURIComponent(id)}`,
  );
  const profile = resource.data?.requesterProfile;
  const back = (
    <BackLink
      href={`/help-desk/requests/${id}${source ? `?from=${encodeURIComponent(source)}` : ""}`}
      label={t("helpDeskViewRequest")}
    />
  );
  if (!profile) {
    return (
      <PageLayout width="reading">
        {resource.loading ? (
          <SkeletonRegion>
            <SkeletonIdentity />
            <SkeletonProperties rows={4} />
          </SkeletonRegion>
        ) : null}
        {resource.error ? (
          <HelpdeskError error={resource.error} retry={resource.refetch} />
        ) : resource.data ? (
          <EmptyState art="warning" title={t("personNotFound")} />
        ) : null}
      </PageLayout>
    );
  }
  return <PersonProfile entry={profile} context={back} />;
}
