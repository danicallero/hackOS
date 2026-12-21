"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { OwnCompanies } from "@/lib/nav";
import { useSessionContext } from "@/lib/session";

/** The company of a representative of exactly one, without company management (H73). */
export function useOwnCompanyId(): number | null {
  const { can, me } = useSessionContext();
  if (can(CAPABILITIES.SPONSORS_MANAGE)) return null;
  return me?.soleSponsorEnterpriseId ?? null;
}

/** The companies a representative without company management has, for the navigation (H73). */
export function useOwnCompanies(): OwnCompanies {
  const { can, me } = useSessionContext();
  if (can(CAPABILITIES.SPONSORS_MANAGE) || !me?.isSponsorRep) return null;
  return me.soleSponsorEnterpriseId ?? "several";
}
