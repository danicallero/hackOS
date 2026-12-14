"use client";

import { useCallback, useEffect, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { ContextualError } from "@/components/common/contextual-error";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { TabBar } from "@/components/common/tab-bar";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs";
import { ApiError, api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";
import { useUrlTab } from "@/lib/url-tab";
import type { Enterprise } from "../enterprises/shared";
import { RsvpTab } from "./rsvp-tab";
import { ChallengesSlot, MerchSlot, ScheduleSlot } from "./slots";

const TABS = ["merch", "challenges", "rsvp", "schedule"] as const;

/** A company representative's planning page (H55, H58, H68, H71, H72). */
export default function SponsorLogisticsPage() {
  const { t } = useLocale();
  const { me } = useSessionContext();
  const isRep = Boolean(me?.isSponsorRep);
  const { tab, setTab } = useUrlTab({ values: TABS, defaultValue: "merch" });

  if (me && !isRep) return <AccessDenied ask={t("sponsorLogistics")} />;

  return (
    <PageLayout>
      <PageHeader title={t("sponsorLogistics")} />
      <Tabs value={tab} onValueChange={setTab}>
        <TabBar aria-label={t("sponsorLogisticsSections")}>
          <TabsTrigger value="merch">{t("sponsorMerch")}</TabsTrigger>
          <TabsTrigger value="challenges">{t("challenges")}</TabsTrigger>
          <TabsTrigger value="rsvp">{t("rsvpSectionTitle")}</TabsTrigger>
          <TabsTrigger value="schedule">{t("sponsorScheduleTab")}</TabsTrigger>
        </TabBar>
        <TabsContent value="merch" className="pt-2">
          <MerchSlot />
        </TabsContent>
        <TabsContent value="challenges" className="pt-2">
          <ChallengesSlot />
        </TabsContent>
        <TabsContent value="rsvp" className="pt-2">
          {isRep && <OwnRsvps />}
        </TabsContent>
        <TabsContent value="schedule" className="pt-2">
          <ScheduleSlot />
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}

function OwnRsvps() {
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
  return <RsvpTab enterpriseId={enterpriseId} />;
}
