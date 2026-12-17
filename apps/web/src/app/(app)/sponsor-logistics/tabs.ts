"use client";

import { useSearchParams } from "next/navigation";
import { useSessionContext } from "@/lib/session";
import { sponsorLogisticsViews } from "@/lib/sponsor-logistics";

/** The views this person has, and the open one: their first when the link names another. */
export function useSponsorLogistics() {
  const { me, canAny } = useSessionContext();
  const requested = useSearchParams().get("tab");
  const views = me ? sponsorLogisticsViews({ canAny, isSponsorRep: me.isSponsorRep }) : [];
  return { views, current: views.find((view) => view.tab === requested) ?? views[0] };
}
