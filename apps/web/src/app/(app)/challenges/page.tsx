"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { redirect, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";
import { ChallengesSheet } from "./challenges-sheet";

/** `?company=<enterpriseId>` opens the page filtered by that company. */
function FilteredChallenges() {
  const { t } = useLocale();
  const router = useRouter();
  const requested = Number(useSearchParams().get("company")) || undefined;
  const [companyId] = useState(requested);
  // The filter outlives the link, so the address must not keep reapplying it.
  useEffect(() => {
    if (requested) router.replace("/challenges", { scroll: false });
  }, [requested, router]);
  return (
    <ChallengesSheet
      scope="all"
      companyId={companyId}
      header={(actions) => <PageHeader title={t("challenges")} secondaryActions={actions} />}
    />
  );
}

export default function ChallengesPage() {
  const { me, canAny } = useSessionContext();
  const staff = canAny(
    CAPABILITIES.SPONSORS_MANAGE,
    CAPABILITIES.QUEUE_ADMIN,
    CAPABILITIES.CHALLENGES_MANAGE,
  );
  if (me?.isSponsorRep && !staff) redirect("/sponsor-logistics?tab=challenges");
  return (
    <PageLayout width="workspace">
      <Suspense>
        <FilteredChallenges />
      </Suspense>
    </PageLayout>
  );
}
