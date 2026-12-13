"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { useLiveQuery } from "@/hooks/use-live-query";
import { api } from "@/lib/api";
import { type Challenge, filterChallengesForEnterprise } from "@/lib/challenges";
import { useSessionContext } from "@/lib/session";
import type { Enterprise } from "../shared";

/**
 * Challenges the company page may show (H43, H44): managers read every
 * challenge and scope it to this enterprise; a linked rep reads only their own
 * enterprises' challenges. Callers must still hide the data from accounts
 * without either access (H55).
 */
export function useEnterpriseChallenges(enterprise: Enterprise, canManage: boolean) {
  const { me } = useSessionContext();
  const isOwnEnterprise = !canManage && Boolean(me?.isSponsorRep);

  const query = useLiveQuery(
    async () => {
      if (canManage) {
        const res = await api.get<{ challenges: Challenge[] }>("/api/challenges");
        return filterChallengesForEnterprise(res.challenges, enterprise.name);
      }
      const { challenges } = await api.get<{ challenges: Challenge[] }>("/api/challenges/mine");
      return filterChallengesForEnterprise(challenges, enterprise.name);
    },
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    {
      enabled: canManage || isOwnEnterprise,
      resourceKey: ["enterprise", enterprise.id, "challenges", canManage ? "all" : "mine"],
    },
  );

  return { ...query, isOwnEnterprise };
}
