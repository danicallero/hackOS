"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import type { SheetScope } from "@/components/common/sponsor-sheet/scope";
import { Skeleton } from "@/components/ui/skeleton";
import { useMyEnterprises } from "@/hooks/use-my-enterprises";
import { ApiError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { type SponsorLogisticsTab, sponsorLogisticsHref } from "@/lib/sponsor-logistics";
import { ChallengesSheet } from "../challenges/challenges-sheet";
import { SponsorProgramme } from "../schedule/sponsor-programme";
import { SponsorScheduleTab } from "../schedule/sponsor-slots-view";
import { MerchSheet } from "../sponsor-merch/merch-sheet";
import { RsvpTab } from "./rsvp-tab";
import { useSponsorLogistics } from "./tabs";

/**
 * Sponsor planning, for a company member or for the organisation with every
 * company (H55, H58, H68, H71, H72); the layout owns its header.
 */
export default function SponsorLogisticsPage() {
  const { current } = useSponsorLogistics();
  if (!current) return null;
  const { tab, scope } = current;
  if (scope === "all") return <OrganisationView key={tab} tab={tab} />;
  return <CompanyView key={tab} tab={tab} />;
}

/** `?company=<enterpriseId>` opens the view on that company, once: the address must not keep reapplying it. */
function useLinkedCompany(tab: SponsorLogisticsTab): number | undefined {
  const router = useRouter();
  const requested = Number(useSearchParams().get("company")) || undefined;
  const [companyId] = useState(requested);
  useEffect(() => {
    if (requested) router.replace(sponsorLogisticsHref(tab), { scroll: false });
  }, [requested, router, tab]);
  return companyId;
}

function OrganisationView({ tab }: { tab: SponsorLogisticsTab }) {
  const companyId = useLinkedCompany(tab);
  if (tab === "schedule") return <SponsorProgramme />;
  return <ScopedView tab={tab} scope="all" companyId={companyId} />;
}

/** The companies the person represents, each named once there are several (H44, H68, H72). */
function CompanyView({ tab }: { tab: SponsorLogisticsTab }) {
  const { t } = useLocale();
  const linked = useLinkedCompany(tab);
  const { data, error, refetch } = useMyEnterprises();

  if (!data) {
    if (!error) return <Skeleton className="h-24 w-full" />;
    const transient = !(error instanceof ApiError) || error.status === 429 || error.status >= 500;
    return (
      <ContextualError
        message={apiErrorText(error, t, t("couldNotLoadYourEnterprise"))}
        onRetry={transient ? () => void refetch() : undefined}
      />
    );
  }
  if (data.length === 0) return <EmptyState title={t("noEnterpriseAssigned")} />;
  const companies = data.map(({ id, name }) => ({ id, name }));
  const companyId = companies.some((company) => company.id === linked) ? linked : undefined;
  if (tab === "schedule") return <SponsorScheduleTab companies={companies} companyId={companyId} />;
  return (
    <ScopedView
      tab={tab}
      scope={{ companies }}
      companyId={companies.length > 1 ? companyId : undefined}
    />
  );
}

function ScopedView({
  tab,
  scope,
  companyId,
}: {
  tab: Exclude<SponsorLogisticsTab, "schedule">;
  scope: SheetScope;
  companyId?: number;
}) {
  const { t } = useLocale();
  if (tab === "rsvp") return <RsvpTab scope={scope} companyId={companyId} />;

  const Sheet = tab === "merch" ? MerchSheet : ChallengesSheet;
  const title = t(tab === "merch" ? "sponsorMerch" : "challenges");
  return (
    <Sheet
      scope={scope}
      companyId={companyId}
      header={(actions) => <PageHeader title={title} secondaryActions={actions} />}
    />
  );
}
