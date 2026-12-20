"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { CreateEnterpriseModal } from "@/app/(app)/enterprises/create-enterprise-modal";
import type { Enterprise } from "@/app/(app)/enterprises/shared";
import { CompanyMark } from "@/components/common/company-mark";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { HeaderActions, HeaderHostContext } from "@/components/common/header-actions";
import { IconButton } from "@/components/common/icon-button";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { SearchField } from "@/components/common/search-field";
import { SkeletonRows } from "@/components/common/skeletons";
import { Button } from "@/components/ui/button";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useIsMobile } from "@/hooks/use-mobile";
import { useMyEnterprises } from "@/hooks/use-my-enterprises";
import { ApiError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { enterprisesResource, fetchListResource } from "@/lib/list-resources";
import { normalizeSearchText } from "@/lib/search-text";
import { useSessionContext } from "@/lib/session";
import { sponsorLogisticsHref } from "@/lib/sponsor-logistics";
import EnterpriseDetailPage from "../enterprises/[id]/page";

export default function CompaniesTab() {
  const { t } = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  const requestedCompanyId = Number(params.get("company")) || undefined;
  const { can, me } = useSessionContext();
  const canManage = can(CAPABILITIES.SPONSORS_MANAGE);
  const isMobile = useIsMobile();
  const [query, setQuery] = useState("");
  const [createOpen, setCreateOpen] = useState(false);

  const managed = useLiveQuery(
    (signal) => fetchListResource<{ enterprises: Enterprise[] }>(enterprisesResource, signal),
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: enterprisesResource.key, enabled: canManage },
  );
  const mine = useMyEnterprises({ enabled: !canManage && Boolean(me?.isSponsorRep) });
  const data = canManage ? managed.data?.enterprises : mine.data;
  const error = canManage ? managed.error : mine.error;
  const refetch = canManage ? managed.refetch : mine.refetch;
  const companies = data ?? [];
  const companyId = canManage
    ? requestedCompanyId
    : requestedCompanyId && companies.some((company) => company.id === requestedCompanyId)
      ? requestedCompanyId
      : companies.length === 1
        ? companies[0]?.id
        : undefined;
  const visible = useMemo(() => {
    const needle = normalizeSearchText(query);
    return companies.filter((company) =>
      normalizeSearchText(`${company.name} ${company.website ?? ""}`).includes(needle),
    );
  }, [companies, query]);
  const openCreate = () => setCreateOpen(true);
  const createAction = canManage ? (
    <HeaderActions>
      {isMobile ? (
        <IconButton label={t("newEnterprise")} onClick={openCreate}>
          <PlusIcon aria-hidden="true" />
        </IconButton>
      ) : (
        <Button onClick={openCreate}>
          <PlusIcon aria-hidden="true" className="size-4" />
          {t("newEnterprise")}
        </Button>
      )}
    </HeaderActions>
  ) : null;

  if (companyId) {
    const backHref =
      requestedCompanyId && (canManage || companies.length > 1)
        ? sponsorLogisticsHref("company")
        : undefined;
    return (
      <>
        {createAction}
        <HeaderHostContext.Provider value={undefined}>
          <EnterpriseDetailPage enterpriseId={companyId} embedded backHref={backHref} />
        </HeaderHostContext.Provider>
        {canManage && (
          <CreateEnterpriseModal
            open={createOpen}
            onOpenChange={setCreateOpen}
            onCreated={async (enterprise) => {
              setCreateOpen(false);
              router.push(sponsorLogisticsHref("company", enterprise.id));
              await managed.refetch();
            }}
          />
        )}
      </>
    );
  }

  const errorIsTransient =
    !(error instanceof ApiError) || error.status === 429 || error.status >= 500;

  return (
    <>
      {createAction}
      {!data && !error ? (
        <SkeletonRows rows={3} meta />
      ) : error && !data ? (
        <ContextualError
          message={apiErrorText(error, t, t("couldNotLoadEnterprises"))}
          onRetry={errorIsTransient ? () => void refetch() : undefined}
        />
      ) : companies.length === 0 ? (
        <EmptyState
          art="shop"
          title={canManage ? t("noEnterprisesYetTitle") : t("noEnterpriseAssigned")}
          description={canManage ? t("createFirstSponsorEnterprise") : undefined}
        />
      ) : (
        <PageSection
          prominent
          title={t("companies")}
          action={
            <SearchField
              id="company-portal-search"
              label={t("searchEnterprisesPlaceholder")}
              placeholder={t("searchEnterprisesPlaceholder")}
              value={query}
              onValueChange={setQuery}
            />
          }
        >
          {visible.length > 0 ? (
            <RowList>
              {visible.map((company) => (
                <PageRow
                  key={company.id}
                  href={sponsorLogisticsHref("company", company.id)}
                  leading={
                    <CompanyMark
                      name={company.name}
                      logoUrl={company.logo_url}
                      logoNegativeUrl={company.logo_negative_url}
                    />
                  }
                  title={company.name}
                  subtitle={company.website}
                />
              ))}
            </RowList>
          ) : (
            <EmptyState art="filters" title={t("noResultsLabel")} />
          )}
        </PageSection>
      )}
      {canManage && (
        <CreateEnterpriseModal
          open={createOpen}
          onOpenChange={setCreateOpen}
          onCreated={async (enterprise) => {
            setCreateOpen(false);
            router.push(sponsorLogisticsHref("company", enterprise.id));
            await managed.refetch();
          }}
        />
      )}
    </>
  );
}
