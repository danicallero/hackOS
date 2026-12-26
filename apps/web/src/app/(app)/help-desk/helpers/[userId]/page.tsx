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
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { useHelpdesk } from "@/components/help-desk/shared";
import { isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import type { DirectoryEntry } from "@/lib/directory";
import type { HelperDetail } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { PersonProfile } from "../../../people/[userId]/person-detail";
import { requestListSource } from "../../navigation";

/** H63: browsing creates no contact. */
export default function HelperPage() {
  const { userId } = useParams<{ userId: string }>();
  const { t } = useLocale();
  const search = useSearchParams();
  const selected = search.get("tab");
  const requestId = search.get("request");
  const source = requestListSource(search.get("from"));
  const requestBack =
    requestId && /^\d+$/.test(requestId)
      ? `/help-desk/requests/${requestId}${source ? `?from=${encodeURIComponent(source)}` : ""}`
      : null;
  const suffix =
    selected && ["mine", "open", "claims"].includes(selected) ? `?tab=${selected}` : "";
  const resource = useHelpdesk<HelperDetail<DirectoryEntry>>(
    ["helper", userId],
    `/api/helpdesk/helpers/${encodeURIComponent(userId)}`,
  );
  const helper = resource.data;
  const backHref = requestBack ?? `/help-desk/helpers${suffix}`;
  const backLabel = t(requestBack ? "helpDeskViewRequest" : "helpDeskHelpers");
  const back = <BackLink href={backHref} label={backLabel} />;
  if (!helper) {
    if (resource.error) {
      const gone = isNotFoundError(resource.error);
      return (
        <PageState
          art={gone ? "lost" : "unplugged"}
          title={gone ? t("personNotFound") : t("helpDeskLoadError")}
          description={gone ? undefined : apiErrorText(resource.error, t, t("helpDeskLoadError"))}
          back={{ href: backHref, label: backLabel }}
          error={resource.error}
          onRetry={gone ? undefined : resource.refetch}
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
  return (
    <PersonProfile
      entry={{
        ...helper.profile,
        helpTopics: helper.profile.helpTopics?.length ? helper.profile.helpTopics : helper.topics,
      }}
      context={back}
      helper={helper}
      visibleRole={helper.visibleRoleName}
      present={helper.present}
    >
      {resource.stale ? (
        <StaleDataNotice error={resource.staleError} onRetry={resource.refetch} />
      ) : null}
    </PersonProfile>
  );
}
