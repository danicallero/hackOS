"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { useLocale } from "@/lib/i18n";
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
  return (
    <PageLayout width="workspace">
      <Suspense>
        <FilteredChallenges />
      </Suspense>
    </PageLayout>
  );
}
