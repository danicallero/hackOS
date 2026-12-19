"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, REALTIME_SCOPES, SSE_TOPICS } from "@hackos/shared/events";
import { useMemo } from "react";
import type { SponsorPage } from "@/components/common/sponsor-page-settings";
import type { Member } from "@/components/logistics/rsvp-matrix";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useHelperProfileOf } from "@/hooks/use-own-helper-profile";
import { api } from "@/lib/api";
import type { Challenge } from "@/lib/challenges";
import { companyPending } from "@/lib/company-pending";
import { useCan, useMe } from "@/lib/session";
import { sponsorLogisticsHref } from "@/lib/sponsor-logistics";
import { sponsorSlotsApi } from "@/lib/sponsor-slots";
import { companyTalks } from "../../schedule/sponsor-talks";

export interface MerchRow {
  id: number;
  enterpriseId: number;
  location: "totebag" | "stand";
  item: string;
}

const sponsorsScope = domainScope(SSE_TOPICS.SPONSORS);

/** Managers read every company's records; a rep reads only their own (H43, H55). */
export function useCompanyChallenges(enterpriseId: number, canManage: boolean) {
  return useLiveQuery(
    async () => {
      const res = await api.get<{ challenges: Challenge[] }>(
        canManage ? "/api/challenges" : "/api/challenges/mine",
      );
      return res.challenges.filter((challenge) => challenge.enterprise_id === enterpriseId);
    },
    sponsorsScope,
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["enterprise", enterpriseId, "challenges", canManage ? "all" : "mine"] },
  );
}

export function useCompanyMerch(enterpriseId: number) {
  return useLiveQuery(
    async () => {
      const res = await api.get<{ items: MerchRow[] }>("/api/sponsor-merch");
      return res.items.filter((row) => row.enterpriseId === enterpriseId);
    },
    sponsorsScope,
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["enterprise", enterpriseId, "summary", "merch"] },
  );
}

/** The company's talks, or one empty entry when it could still book an hour; nothing otherwise. */
export function useCompanyTalks(enterpriseId: number) {
  return useLiveQuery(
    async () => {
      const workspace = await sponsorSlotsApi.workspaceOf(enterpriseId);
      const talks = companyTalks(workspace);
      const bookable = workspace.claimsLeft > 0 && workspace.slots.some((slot) => !slot.claimedBy);
      return talks.length > 0 || bookable ? [talks] : [];
    },
    REALTIME_SCOPES.PUBLIC_CONTENT,
    [EVENTS.DATA_CHANGED],
    { resourceKey: ["enterprise", enterpriseId, "talks"] },
  );
}

/** The organisation's deadline for each planning page (H71, H73). */
export function useSponsorPageDeadlines() {
  return useLiveQuery(
    async (signal) => {
      const [challenges, merch, schedule] = await Promise.all(
        (["challenges", "merch", "schedule"] as const).map((page) =>
          api.get<SponsorPage>(`/api/sponsor-pages/${page}`, { signal }),
        ),
      );
      return {
        challenges: challenges?.dueDate ?? null,
        merch: merch?.dueDate ?? null,
        schedule: schedule?.dueDate ?? null,
      };
    },
    sponsorsScope,
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["sponsor-pages", "deadlines"] },
  );
}

/** Colleagues and their answers; only a company's own members may read them (H43, H55). */
export function useCompanyTeamAnswers(enterpriseId: number, enabled: boolean) {
  return useLiveQuery(
    (signal) =>
      api.get<{ members: Member[] }>(`/api/enterprises/${enterpriseId}/rsvps`, { signal }),
    sponsorsScope,
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["enterprise", enterpriseId, "rsvps", "members"], enabled },
  );
}

/** H73: a company's records and what each still needs, for its page and for Home. */
export function useCompanyPending(enterpriseId: number, canManage: boolean) {
  const challenges = useCompanyChallenges(enterpriseId, canManage);
  const merch = useCompanyMerch(enterpriseId);
  const talks = useCompanyTalks(enterpriseId);
  const deadlines = useSponsorPageDeadlines();
  // Only the company's own members may read their colleagues' answers (H55).
  const team = useCompanyTeamAnswers(enterpriseId, !canManage);
  const me = useMe();
  const member = !canManage && Boolean(me?.hasEventAccess);
  const offersHelp = useCan(CAPABILITIES.HELPDESK_OFFER) && !canManage;
  const helper = useHelperProfileOf(undefined, offersHelp);
  const userId = me?.id ?? null;
  const dietaryMissing = me?.pendingProfileTasks.includes("dietary") ?? false;
  const published = offersHelp && helper.data?.eligible ? helper.data.published : null;
  const items = useMemo(() => {
    if (!challenges.data || !merch.data || !talks.data || !deadlines.data) return null;
    const company = canManage ? enterpriseId : undefined;
    return companyPending({
      challenges: challenges.data,
      canPublish: canManage,
      talks: talks.data[0] ?? null,
      merchCount: merch.data.length,
      team: team.data,
      self: member && userId !== null ? { userId, dietaryMissing } : null,
      helper: published === null ? null : { published },
      dueDate: deadlines.data,
      hrefs: {
        talks: sponsorLogisticsHref("schedule", company),
        merch: sponsorLogisticsHref("merch", company),
        rsvp: sponsorLogisticsHref("rsvp"),
        team: `/enterprises/${enterpriseId}#enterprise-members`,
        dietary: "/settings/profile?tab=preferences",
        attendance: "/settings/profile?tab=attendance",
        helper: "/settings/profile?tab=mentoring",
      },
    });
  }, [
    challenges.data,
    merch.data,
    talks.data,
    deadlines.data,
    team.data,
    canManage,
    enterpriseId,
    member,
    userId,
    dietaryMissing,
    published,
  ]);
  return { challenges, merch, talks, items };
}
