"use client";

import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { useLocale } from "@/lib/i18n";
import { MerchSheet } from "./merch-sheet";

export default function SponsorMerchPage() {
  const { t } = useLocale();
  return (
    <PageLayout>
      <PageHeader title={t("sponsorMerch")} />
      <MerchSheet scope="all" />
    </PageLayout>
  );
}
