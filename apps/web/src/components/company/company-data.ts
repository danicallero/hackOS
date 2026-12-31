"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, REALTIME_SCOPES, SSE_TOPICS } from "@hackos/shared/events";
import { companyPostHref } from "@hackos/shared/notification-destinations";
import { useMemo } from "react";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useHelperProfileOf } from "@/hooks/use-own-helper-profile";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { NETWORK } from "@/lib/campaign-delivery-copy";
import { type Challenge, textForDisplay } from "@/lib/challenges";
import { companyPending } from "@/lib/company-pending";
import { companyPostsApi } from "@/lib/company-posts";
import type { Enterprise } from "@/lib/enterprises";
import { useLocale } from "@/lib/i18n";
import { openSteps, readOnboarding } from "@/lib/onboarding";
import { useCan } from "@/lib/session";
import { companyDescriptionHref, sponsorLogisticsHref } from "@/lib/sponsor-logistics";
import type { SponsorPage } from "@/lib/sponsor-page";
import { sponsorSlotsApi } from "@/lib/sponsor-slots";
import { companyTalks, hoursToGive } from "@/lib/sponsor-talks";

export interface MerchRow {
  id: number;
  enterpriseId: number;
  location: "totebag" | "stand";
  item: string;
}

const sponsorsScope = domainScope(SSE_TOPICS.SPONSORS);

export function useCompanyRecord(enterpriseId: number, enabled = true) {
  return useLiveQuery(
    (signal) => api.get<Enterprise>(`/api/enterprises/${enterpriseId}`, { signal }),
    sponsorsScope,
    [EVENTS.DOMAIN_CHANGED],
    { enabled, resourceKey: ["enterprise", enterpriseId] },
  );
}

/** H43, H55 */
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

export function useCompanyTalks(enterpriseId: number) {
  const query = useLiveQuery(
    async () => {
      const workspace = await sponsorSlotsApi.workspaceOf(enterpriseId);
      const talks = companyTalks(workspace);
      const { slots, claimsLeft } = workspace;
      const bookable = hoursToGive(slots, enterpriseId, claimsLeft > 0).length > 0;
      return talks.length > 0 || bookable ? [{ talks, bookable }] : [];
    },
    REALTIME_SCOPES.PUBLIC_CONTENT,
    [EVENTS.DATA_CHANGED],
    { resourceKey: ["enterprise", enterpriseId, "talks"] },
  );
  // A draft takes no hour, so only the companies' own stream announces it.
  useLiveReload(sponsorsScope, [EVENTS.DOMAIN_CHANGED], () => query.refetch("sse"));
  return query;
}

/** #2207: the posts whose company has to approve them. */
export function useCompanyPosts(enterpriseId: number) {
  return useLiveQuery(
    (signal) => companyPostsApi.list(enterpriseId, signal),
    sponsorsScope,
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["enterprise", enterpriseId, "posts"] },
  );
}

/** H71, H73 */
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

/** H73 */
export function useCompanyPending(enterpriseId: number, canManage: boolean) {
  const { language } = useLocale();
  const record = useCompanyRecord(enterpriseId);
  const challenges = useCompanyChallenges(enterpriseId, canManage);
  const merch = useCompanyMerch(enterpriseId);
  const talks = useCompanyTalks(enterpriseId);
  const posts = useCompanyPosts(enterpriseId);
  const deadlines = useSponsorPageDeadlines();
  const offersHelp = useCan(CAPABILITIES.HELPDESK_OFFER) && !canManage;
  const helper = useHelperProfileOf(undefined, offersHelp);
  const journey = useServerResource(["me", "onboarding"], (signal) => readOnboarding(signal), {
    enabled: offersHelp,
  });
  // H61: whoever said no was told we would not ask again.
  const asked = openSteps(journey.data).some((step) => step.step === "mentor_profile");
  const published = asked && helper.data?.eligible ? helper.data.published : null;
  const items = useMemo(() => {
    if (!record.data || !challenges.data || !merch.data || !talks.data || !deadlines.data)
      return null;
    if (!posts.data) return null;
    const company = canManage ? enterpriseId : undefined;
    const { description, description_i18n } = record.data;
    return companyPending({
      hasDescription: Boolean(textForDisplay(description_i18n ?? description ?? "", language)),
      challenges: challenges.data,
      canPublish: canManage,
      talks: talks.data[0]?.talks ?? null,
      hourToGive: talks.data[0]?.bookable ?? false,
      merchCount: merch.data.length,
      posts: posts.data.canDecide
        ? posts.data.items
            .filter(({ status }) => status === "pending")
            .map(({ deliveryId, plannedOn, post }) => ({
              ...{ id: deliveryId, dueDate: plannedOn, network: NETWORK[post.channel.network] },
              href: companyPostHref(enterpriseId, deliveryId),
            }))
        : [],
      helper: published === null ? null : { published },
      dueDate: deadlines.data,
      hrefs: {
        description: companyDescriptionHref(enterpriseId),
        talks: sponsorLogisticsHref("schedule", company),
        merch: sponsorLogisticsHref("merch", company),
        helper: "/settings/profile?tab=mentoring",
      },
    });
  }, [
    record.data,
    challenges.data,
    merch.data,
    talks.data,
    posts.data,
    deadlines.data,
    canManage,
    enterpriseId,
    published,
    language,
  ]);
  return { challenges, merch, talks, posts, items };
}
