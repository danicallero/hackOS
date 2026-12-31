"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { CreateEnterpriseModal } from "@/app/(app)/enterprises/create-enterprise-modal";
import { CompanyMark } from "@/components/common/company-mark";
import { DataTable } from "@/components/common/data-table";
import { EmptyState } from "@/components/common/empty-state";
import { HeaderActions, HeaderHostContext } from "@/components/common/header-actions";
import { ListToolbar } from "@/components/common/list-toolbar";
import { LoadFailure } from "@/components/common/load-failure";
import { MobileLinkRow } from "@/components/common/mobile-row";
import { SkeletonRows } from "@/components/common/skeletons";
import { Button } from "@/components/ui/button";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useMyEnterprises } from "@/hooks/use-my-enterprises";
import { type Enterprise, websiteLabel } from "@/lib/enterprises";
import { useLocale } from "@/lib/i18n";
import { enterprisesResource, fetchListResource } from "@/lib/list-resources";
import { normalizeSearchText } from "@/lib/search-text";
import { useSessionContext } from "@/lib/session";
import { sponsorLogisticsHref } from "@/lib/sponsor-logistics";
import { EnterpriseDetail } from "../enterprises/[id]/enterprise-detail";

export default function CompaniesTab() {
  const { t } = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  const requestedCompanyId = Number(params.get("company")) || undefined;
  const { can, me } = useSessionContext();
  const canManage = can(CAPABILITIES.SPONSORS_MANAGE);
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
      <Button onClick={openCreate}>
        <PlusIcon aria-hidden="true" />
        {t("createEnterprise")}
      </Button>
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
          <EnterpriseDetail enterpriseId={companyId} embedded backHref={backHref} />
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

  return (
    <>
      {createAction}
      {!data && !error ? (
        <SkeletonRows rows={3} meta />
      ) : error && !data ? (
        <LoadFailure title={t("couldNotLoadEnterprises")} error={error} onRetry={() => refetch()} />
      ) : companies.length === 0 ? (
        <EmptyState
          art="stand"
          title={canManage ? t("noEnterprisesYetTitle") : t("notInAnyEnterprise")}
          description={canManage ? t("createFirstSponsorEnterprise") : undefined}
        />
      ) : (
        <div className="space-y-3">
          <ListToolbar
            search={{
              id: "company-portal-search",
              label: t("searchEnterprisesPlaceholder"),
              placeholder: t("searchEnterprisesPlaceholder"),
              value: query,
              onValueChange: setQuery,
            }}
          />
          <DataTable
            label={t("enterprises")}
            data={visible}
            getRowId={(company) => String(company.id)}
            getRowHref={(company) => sponsorLogisticsHref("company", company.id)}
            columns={[
              {
                id: "name",
                header: t("roomEnterpriseColumn"),
                cell: (company) => (
                  <span className="flex min-w-0 items-center gap-3">
                    <CompanyMark
                      name={company.name}
                      logoUrl={company.logo_url}
                      logoNegativeUrl={company.logo_negative_url}
                    />
                    <span className="min-w-0 type-row-title wrap-anywhere">{company.name}</span>
                  </span>
                ),
              },
              {
                id: "website",
                header: t("colWebsite"),
                cell: (company) => (
                  <span className="block truncate">{websiteLabel(company.website)}</span>
                ),
              },
            ]}
            renderMobileRow={(company) => (
              <MobileLinkRow
                href={sponsorLogisticsHref("company", company.id)}
                title={company.name}
                leading={
                  <CompanyMark
                    name={company.name}
                    logoUrl={company.logo_url}
                    logoNegativeUrl={company.logo_negative_url}
                  />
                }
              >
                {websiteLabel(company.website)}
              </MobileLinkRow>
            )}
            empty={{ title: t("noEnterprisesYetTitle"), art: "stand" }}
            filteredEmpty={{ active: query.trim() !== "", onClear: () => setQuery("") }}
          />
        </div>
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
