"use client";

import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { CompanyMark } from "@/components/common/company-mark";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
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
    body = <EmptyState title={t("noEnterpriseAssigned")} />;
  } else {
    body = (
      <ul className="max-w-2xl divide-y divide-border border-y">
        {data.map((enterprise) => (
          <li key={enterprise.id}>
            <Link
              href={`/enterprises/${enterprise.id}`}
              className="button-interaction flex items-center gap-3 px-2 py-3 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <CompanyMark
                name={enterprise.name}
                logoUrl={enterprise.logo_url}
                logoNegativeUrl={enterprise.logo_negative_url}
              />
              <span className="min-w-0 flex-1 truncate font-medium">{enterprise.name}</span>
              <CaretRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <PageLayout>
      <PageHeader title={t("enterprises")} />
      {body}
    </PageLayout>
  );
}
