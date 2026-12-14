"use client";

import { EmptyState } from "@/components/common/empty-state";
import { useLocale } from "@/lib/i18n";
import ChallengesPage from "../challenges/page";
import SponsorMerchPage from "../sponsor-merch/page";

export function MerchSlot() {
  return <SponsorMerchPage />;
}

export function ChallengesSlot() {
  return <ChallengesPage />;
}

export function ScheduleSlot() {
  const { t } = useLocale();
  return <EmptyState title={t("sponsorTalksPending")} />;
}
