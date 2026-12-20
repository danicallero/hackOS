"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { CompanyMark } from "@/components/common/company-mark";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageRow, RowList } from "@/components/common/page-section";
import { Skeleton } from "@/components/ui/skeleton";
import { useMyEnterprises } from "@/hooks/use-my-enterprises";
import { ApiError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";

/** A representative's companies: one opens directly, several are listed to choose from (H44, H73). */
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
    const transient = !(error instanceof ApiError) || error.status === 429 || error.status >= 500;
    body = (
      <ContextualError
        message={apiErrorText(error, t, t("couldNotLoadYourEnterprise"))}
        onRetry={transient ? () => void refetch() : undefined}
      />
    );
  } else if (!data || sole) {
    body = (
      <div className="space-y-2" aria-busy="true">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
      </div>
    );
  } else if (data.length === 0) {
    body = <EmptyState art="shop" title={t("noEnterpriseAssigned")} />;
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
