"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";
import { MerchSheet } from "./merch-sheet";

export default function SponsorMerchPage() {
  const { t } = useLocale();
  const { me, can } = useSessionContext();
  if (me?.isSponsorRep && !can(CAPABILITIES.SPONSORS_MANAGE))
    redirect("/sponsor-logistics?tab=merch");
  return (
    <PageLayout>
      <MerchSheet
        scope="all"
        header={(actions) => <PageHeader title={t("sponsorMerch")} secondaryActions={actions} />}
      />
    </PageLayout>
  );
}
