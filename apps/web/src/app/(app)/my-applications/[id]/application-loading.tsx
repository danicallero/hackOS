"use client";

import { BackLink } from "@/components/common/back-link";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import {
  SkeletonForm,
  SkeletonProperties,
  SkeletonRegion,
  SkeletonSection,
} from "@/components/common/skeletons";
import { useLocale } from "@/lib/i18n";

/** H55, H72 */
export function ApplicationLoading() {
  const { t } = useLocale();
  return (
    <PageLayout width="content">
      <PageHeader
        context={<BackLink href="/my-applications" label={t("myApplications")} />}
        title={t("tabApplication")}
      />
      <SkeletonRegion>
        <SkeletonSection>
          <SkeletonProperties rows={3} />
        </SkeletonSection>
        <SkeletonSection>
          <SkeletonForm fields={4} />
        </SkeletonSection>
      </SkeletonRegion>
    </PageLayout>
  );
}
