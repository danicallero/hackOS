"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { OwnCompanies } from "@/lib/nav";
import { useSessionContext } from "@/lib/session";

/** H73: only for a representative of exactly one company without company management. */
export function useOwnCompanyId(): number | null {
  const { can, me } = useSessionContext();
  if (can(CAPABILITIES.SPONSORS_MANAGE)) return null;
  return me?.soleSponsorEnterpriseId ?? null;
}

/** H73. */
export function useOwnCompanies(): OwnCompanies {
  const { can, me } = useSessionContext();
  if (can(CAPABILITIES.SPONSORS_MANAGE) || !me?.isSponsorRep) return null;
  return me.soleSponsorEnterpriseId ?? "several";
}
