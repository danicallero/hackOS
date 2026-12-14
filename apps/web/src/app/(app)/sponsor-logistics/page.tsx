"use client";

import { useCallback, useEffect, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";
import type { Enterprise } from "../enterprises/shared";
import { RsvpTab } from "./rsvp-tab";
import { ChallengesSlot, MerchSlot, ScheduleSlot } from "./slots";
import { useSponsorLogisticsTab } from "./tabs";

/** A company member's planning page (H55, H58, H68, H71, H72); the layout owns its header. */
export default function SponsorLogisticsPage() {
  const { me } = useSessionContext();
  const tab = useSponsorLogisticsTab();

  if (tab === "merch") return <MerchSlot />;
  if (tab === "challenges") return <ChallengesSlot />;
  if (tab === "schedule") return <ScheduleSlot />;
  return me?.isSponsorRep ? <OwnRsvps /> : null;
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
