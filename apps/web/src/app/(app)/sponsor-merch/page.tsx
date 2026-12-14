"use client";

import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { useLocale } from "@/lib/i18n";
import { MerchSheet } from "./merch-sheet";

export default function SponsorMerchPage() {
  const { t } = useLocale();
  return (
    <PageLayout>
      <MerchSheet
        scope="all"
        header={(actions) => <PageHeader title={t("sponsorMerch")} secondaryActions={actions} />}
      />
    </PageLayout>
  );
}
