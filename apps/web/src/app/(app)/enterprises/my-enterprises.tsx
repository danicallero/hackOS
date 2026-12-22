"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { CompanyMark } from "@/components/common/company-mark";
import { EmptyState } from "@/components/common/empty-state";
import { LoadFailure } from "@/components/common/load-failure";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageRow, RowList } from "@/components/common/page-section";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { useMyEnterprises } from "@/hooks/use-my-enterprises";
import { ApiError } from "@/lib/api";
import { useLocale } from "@/lib/i18n";

/** H44, H73 */
export function MyEnterprises() {
  const { t } = useLocale();
  const router = useRouter();
  const { data, error, refetch } = useMyEnterprises();
  const sole = data?.length === 1 ? data[0] : null;
  useEffect(() => {
    if (sole) router.replace(`/enterprises/${sole.id}`);
  }, [sole, router]);

  let body: React.ReactNode;
  if (!data && error) {
    const _transient = !(error instanceof ApiError) || error.status === 429 || error.status >= 500;
    body = (
      <LoadFailure
        title={t("couldNotLoadYourEnterprise")}
        error={error}
        onRetry={() => void refetch()}
      />
    );
  } else if (!data || sole) {
    body = (
      <SkeletonRegion>
        <SkeletonRows rows={2} meta />
      </SkeletonRegion>
    );
  } else if (data.length === 0) {
    body = <EmptyState art="shop" title={t("notInAnyEnterprise")} />;
  } else {
    body = (
      <div className="max-w-(--page-width-reading)">
        <RowList>
          {data.map((enterprise) => (
            <PageRow
              key={enterprise.id}
              href={`/enterprises/${enterprise.id}`}
              leading={
                <CompanyMark
                  name={enterprise.name}
                  logoUrl={enterprise.logo_url}
                  logoNegativeUrl={enterprise.logo_negative_url}
                />
              }
              title={enterprise.name}
            />
          ))}
        </RowList>
      </div>
    );
  }

  return (
    <PageLayout>
      <PageHeader
        title={t("myEnterprises")}
        count={data && data.length > 1 ? data.length : undefined}
      />
      {body}
    </PageLayout>
  );
}
