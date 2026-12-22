"use client";

import { BackLink } from "@/components/common/back-link";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { SkeletonForm, SkeletonRegion, SkeletonSection } from "@/components/common/skeletons";
import { useLocale } from "@/lib/i18n";
import { ApplicationTimeline } from "./application-sections";

/** H55, H72 */
export function ApplicationLoading() {
  const { t } = useLocale();
  return (
    <PageLayout width="content">
      <PageHeader
        context={<BackLink href="/my-applications" label={t("myApplications")} />}
        title={t("tabApplication")}
      />
      <ApplicationTimeline response={null} loading />
      <SkeletonRegion className="max-w-(--page-width-form)">
        <SkeletonSection prominent>
          <SkeletonForm fields={4} />
        </SkeletonSection>
        <SkeletonSection prominent>
          <SkeletonForm fields={4} />
        </SkeletonSection>
      </SkeletonRegion>
    </PageLayout>
  );
}
