"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { PageHeader } from "@/components/common/page-header";
import type { SheetScope } from "@/components/common/sponsor-sheet/scope";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { type SponsorLogisticsTab, sponsorLogisticsHref } from "@/lib/sponsor-logistics";
import { ChallengesSheet } from "../challenges/challenges-sheet";
import type { Enterprise } from "../enterprises/shared";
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
  return tab === "schedule" ? <SponsorScheduleTab /> : <CompanyView tab={tab} />;
}

/** `?company=<enterpriseId>` opens the view filtered by that company. */
function OrganisationView({ tab }: { tab: SponsorLogisticsTab }) {
  const router = useRouter();
  const requested = Number(useSearchParams().get("company")) || undefined;
  const [companyId] = useState(requested);
  // The filter outlives the link, so the address must not keep reapplying it.
  useEffect(() => {
    if (requested) router.replace(sponsorLogisticsHref(tab), { scroll: false });
  }, [requested, router, tab]);
  if (tab === "schedule") return <SponsorProgramme />;
  return <ScopedView tab={tab} scope="all" companyId={companyId} />;
}

function CompanyView({ tab }: { tab: Exclude<SponsorLogisticsTab, "schedule"> }) {
  const { t } = useLocale();
  const [enterpriseId, setEnterpriseId] = useState<number | null>(null);
  const [error, setError] = useState<unknown>(null);
  const load = useCallback(() => {
    setError(null);
    api
      .get<Enterprise>("/api/enterprises/mine")
      .then((enterprise) => setEnterpriseId(enterprise.id))
      .catch(setError);
  }, []);
  useEffect(load, [load]);

  if (error) {
    const transient = !(error instanceof ApiError) || error.status === 429 || error.status >= 500;
    return (
      <ContextualError
        message={apiErrorText(error, t, t("couldNotLoadYourEnterprise"))}
        onRetry={transient ? load : undefined}
      />
    );
  }
  if (enterpriseId === null) return <Skeleton className="h-24 w-full" />;
  return <ScopedView tab={tab} scope={{ enterpriseId }} />;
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
