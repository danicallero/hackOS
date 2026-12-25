"use client";
import { useParams, useSearchParams } from "next/navigation";
import { BackLink } from "@/components/common/back-link";
import { PageLayout } from "@/components/common/page-layout";
import { PageState } from "@/components/common/page-state";
import {
  SkeletonIdentity,
  SkeletonProperties,
  SkeletonRegion,
} from "@/components/common/skeletons";
import { useHelpdesk } from "@/components/help-desk/shared";
import { apiErrorText } from "@/lib/api-error-text";
import type { HelpRequest } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { PersonProfile } from "../../../../people/[userId]/person-detail";
import { requestListSource } from "../../../navigation";

/** H64 */
export default function RequesterPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useLocale();
  const source = requestListSource(useSearchParams().get("from"));
  const resource = useHelpdesk<HelpRequest>(
    ["request", id],
    `/api/helpdesk/requests/${encodeURIComponent(id)}`,
  );
  const profile = resource.data?.requesterProfile;
  const backHref = `/help-desk/requests/${id}${source ? `?from=${encodeURIComponent(source)}` : ""}`;
  const back = <BackLink href={backHref} label={t("helpDeskViewRequest")} />;
  if (!profile) {
    if (resource.error || resource.data) {
      return (
        <PageState
          art={resource.error ? "unplugged" : "lost"}
          title={resource.error ? t("helpDeskLoadError") : t("personNotFound")}
          description={
            resource.error ? apiErrorText(resource.error, t, t("helpDeskLoadError")) : undefined
          }
          back={{ href: backHref, label: t("helpDeskViewRequest") }}
          error={resource.error}
          onRetry={resource.error ? resource.refetch : undefined}
        />
      );
    }
    return (
      <PageLayout width="reading">
        <SkeletonRegion>
          <SkeletonIdentity />
          <SkeletonProperties rows={4} />
        </SkeletonRegion>
      </PageLayout>
    );
  }
  return <PersonProfile entry={profile} context={back} />;
}
