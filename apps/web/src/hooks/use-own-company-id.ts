"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useSessionContext } from "@/lib/session";

/** The company of a representative of exactly one, without company management (H73). */
export function useOwnCompanyId(): number | null {
  const { can, me } = useSessionContext();
  if (can(CAPABILITIES.SPONSORS_MANAGE)) return null;
  return me?.soleSponsorEnterpriseId ?? null;
}
