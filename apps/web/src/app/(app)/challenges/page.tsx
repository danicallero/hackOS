"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { redirect, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { PageLayout } from "@/components/common/page-layout";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";
import { sponsorLogisticsHref } from "@/lib/sponsor-logistics";
import { StaffChallengeList } from "./challenge-list";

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
  if (status === "loading") return null;
  if (!staff) {
    if (me?.isSponsorRep) redirect(sponsorLogisticsHref("challenges", companyId));
    return <AccessDenied ask={t("challenges")} />;
  }

  return (
    <PageLayout width="workspace">
      <StaffChallengeList
        companyId={companyId}
        canCreate={canAny(CAPABILITIES.SPONSORS_MANAGE, CAPABILITIES.CHALLENGES_MANAGE)}
        canManagePortal={canAny(CAPABILITIES.SPONSORS_MANAGE)}
      />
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
