"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { HeaderActions } from "@/components/common/header-actions";
import { PageHeader } from "@/components/common/page-header";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import type { SheetScope } from "@/components/common/sponsor-sheet/scope";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useMyEnterprises } from "@/hooks/use-my-enterprises";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { ApiError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { type SponsorLogisticsTab, sponsorLogisticsHref } from "@/lib/sponsor-logistics";
import { ChallengesSheet } from "../challenges/challenges-sheet";
import { SponsorProgramme } from "../schedule/sponsor-programme";
import { SponsorScheduleTab } from "../schedule/sponsor-slots-view";
import { MerchSheet } from "../sponsor-merch/merch-sheet";
import CompaniesTab from "./companies-tab";
import { RsvpTab } from "./rsvp-tab";
import { useSponsorLogistics } from "./tabs";

/** The company portal keeps its header in the layout and gates each view by capability (H55, H73). */
export default function SponsorLogisticsPage() {
  const { current } = useSponsorLogistics();
  const requestedCompanyId = Number(useSearchParams().get("company")) || undefined;
  if (!current) return null;
  const tab = current.tab;
  if (tab === "company") return <CompaniesTab />;
  if (current.scope === "all") {
    if (tab === "challenges") return <ChallengesSheet scope="all" />;
    if (tab === "schedule") return <SponsorProgramme nav={null} />;
    return <ScopedView tab={tab} scope="all" companyId={requestedCompanyId} />;
  }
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

/** The companies the person represents, each named once there are several (H44, H68, H72). */
function CompanyView({ tab }: { tab: Exclude<SponsorLogisticsTab, "company"> }) {
  const { t } = useLocale();
  const linked = useLinkedCompany(tab);
  const { data, error, refetch } = useMyEnterprises();

  if (!data) {
    if (!error)
      return (
        <SkeletonRegion>
          <SkeletonRows rows={2} meta />
        </SkeletonRegion>
      );
    const transient = !(error instanceof ApiError) || error.status === 429 || error.status >= 500;
    return (
      <ContextualError
        message={apiErrorText(error, t, t("couldNotLoadYourEnterprise"))}
        onRetry={transient ? () => void refetch() : undefined}
      />
    );
  }
  if (data.length === 0) return <EmptyState art="shop" title={t("noEnterpriseAssigned")} />;
  const companies = data.map(({ id, name }) => ({ id, name }));
  const companyId = companies.some((company) => company.id === linked) ? linked : undefined;
  if (tab === "schedule") return <CompanyTalks companies={companies} companyId={companyId} />;
  return (
    <ScopedView
      tab={tab}
      scope={{ companies }}
      companyId={companies.length > 1 ? companyId : undefined}
    />
  );
}

type Company = { id: number; name: string };

/** Talks are booked for one company at a time, picked in the header when there are several (H44, H68). */
function CompanyTalks({ companies, companyId }: { companies: Company[]; companyId?: number }) {
  const { t } = useLocale();
  const [chosen, setChosen] = usePersistedState<number | null>("sponsor-talks:company", null);
  const [linked, setLinked] = useState(companyId);
  useEffect(() => {
    if (companyId !== undefined) setChosen(companyId);
  }, [companyId, setChosen]);
  const choose = (id: number) => {
    setLinked(undefined);
    setChosen(id);
  };
  const company =
    companies.find((option) => option.id === (linked ?? chosen)) ?? (companies[0] as Company);
  return (
    <>
      {companies.length > 1 && (
        <HeaderActions>
          <Select value={String(company.id)} onValueChange={(value) => choose(Number(value))}>
            <SelectTrigger className="w-56 max-w-full" aria-label={t("colEnterprise")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {companies.map((option) => (
                <SelectItem key={option.id} value={String(option.id)}>
                  {option.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </HeaderActions>
      )}
      <SponsorScheduleTab
        key={company.id}
        company={company}
        siblings={companies.filter((option) => option.id !== company.id)}
        onCompany={choose}
      />
    </>
  );
}

function ScopedView({
  tab,
  scope,
  companyId,
}: {
  tab: Exclude<SponsorLogisticsTab, "company" | "schedule">;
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
