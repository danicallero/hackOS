"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { redirect, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { UnderlineNav } from "@/components/common/underline-nav";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";
import { sponsorLogisticsHref } from "@/lib/sponsor-logistics";
import { StaffChallengeList } from "./challenge-list";
import { ChallengesSheet } from "./challenges-sheet";

/**
 * Challenges: every company's challenges for staff, opening each record
 * (object-first IA, H44, H45, H71). A representative keeps their company's
 * portal, so their links land there.
 */
export default function ChallengesPage() {
  const { t } = useLocale();
  const { canAny, me, status } = useSessionContext();
  const staff = canAny(
    CAPABILITIES.SPONSORS_MANAGE,
    CAPABILITIES.QUEUE_ADMIN,
    CAPABILITIES.CHALLENGES_MANAGE,
  );
  const companyId = useLinkedCompany();
  const view = useSearchParams().get("view") === "logistics" ? "logistics" : "all";
  if (status === "loading") return null;
  if (!staff) {
    if (me?.isSponsorRep) redirect(sponsorLogisticsHref("challenges", companyId));
    return <AccessDenied ask={t("challenges")} />;
  }
  const nav = (
    <UnderlineNav
      label={t("challenges")}
      items={[
        { href: "/challenges", label: t("viewAll"), current: view === "all" },
        {
          href: "/challenges?view=logistics",
          label: t("logistics"),
          current: view === "logistics",
        },
      ]}
    />
  );
  return (
    <PageLayout>
      {view === "logistics" ? (
        <ChallengesSheet
          scope="all"
          companyId={companyId}
          header={(actions, create) => (
            <PageHeader
              title={t("challenges")}
              nav={nav}
              secondaryActions={actions}
              primaryAction={create}
            />
          )}
        />
      ) : (
        <StaffChallengeList
          companyId={companyId}
          canCreate={canAny(CAPABILITIES.SPONSORS_MANAGE, CAPABILITIES.CHALLENGES_MANAGE)}
          canManagePortal={canAny(CAPABILITIES.SPONSORS_MANAGE)}
          nav={nav}
        />
      )}
    </PageLayout>
  );
}

/** `?company=<enterpriseId>` opens the list on that company, once: the address must not keep reapplying it. */
function useLinkedCompany(): number | undefined {
  const router = useRouter();
  const requested = Number(useSearchParams().get("company")) || undefined;
  const [companyId] = useState(requested);
  useEffect(() => {
    if (requested) {
      const params = new URLSearchParams(window.location.search);
      params.delete("company");
      router.replace(`/challenges${params.size ? `?${params}` : ""}`, { scroll: false });
    }
  }, [requested, router]);
  return companyId;
}
