"use client";

import { useSearchParams } from "next/navigation";
import { resolveUrlTab } from "@/lib/url-tab";

const TABS = ["merch", "challenges", "rsvp", "schedule"] as const;

export function useSponsorLogisticsTab() {
  const requested = useSearchParams().get("tab");
  return resolveUrlTab(requested, { values: TABS, defaultValue: "merch" });
}
